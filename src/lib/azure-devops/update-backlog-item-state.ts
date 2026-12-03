import "server-only";

import { resolveAdoProfile } from "@/lib/auth/resolve-ado-profile";
import { getBacklogItemFetchFieldNames, resolveBacklogResponsableFields } from "@/lib/azure-devops/backlog-item-fields";
import {
  type BacklogResponsableFieldConfig,
} from "@/lib/azure-devops/backlog-item-fields-config";
import { adoFetch, adoAuthHeader, adoProjectBase } from "@/lib/azure-devops/client";
import type { AdoCallerAuth } from "@/lib/azure-devops/resolve-auth";
import { resolveIdentityPatchValue } from "@/lib/azure-devops/resolve-identity-patch-value";
import { validateBacklogStateTransition } from "@/lib/azure-devops/validate-backlog-transition";
import {
  buildScalarFieldPatchOps,
  type WorkItemFieldPatchOp,
} from "@/lib/azure-devops/work-item-patch";
import { listBacklogItemStates, listTeamMembers } from "@/lib/azure-devops/work-item-type-states";
import { toWorkingDateKey } from "@/lib/azure-devops/working-date-field";
import {
  buildWorkItemTagsPatchOp,
  buildWorkflowTagPatchOp,
  SYSTEM_TAGS_FIELD,
} from "@/lib/work-items/patch-user-story-workflow-tag";
import type { UserStoryWorkflowTagOption } from "@/lib/work-items/user-story-workflow-tags";

const SYSTEM_STATE = "System.State";

export type UpdateBacklogItemStateParams = {
  workItemId: number;
  state: string;
  team?: string;
  startDate?: string;
  targetDate?: string;
  /**
   * Mapa `referenceName → displayName` para los Responsables del proyecto.
   * Se configuran por proyecto en `project-fields-config.ts` o en `AZDO_PBI_FIELD_*`.
   * Si falta un valor y el campo tiene `defaultToCurrentUser=true`, se usa
   * el usuario logueado como Responsable.
   */
  responsables?: Readonly<Record<string, string>>;
  workflowTag?: UserStoryWorkflowTagOption;
  tags?: readonly string[];
};

export type UpdateBacklogItemStateResult =
  | { ok: true; state: string }
  | { ok: false; status: number; body: string };

function authHeader(auth: AdoCallerAuth): string {
  return adoAuthHeader(auth);
}

/**
 * Para cada Responsable configurado, devuelve el displayName a usar:
 * 1) `params.responsables[ref]` (lo que el usuario completó en el form).
 * 2) Si el campo tiene `defaultToCurrentUser=true`, el displayName del usuario logueado.
 * 3) Si no, cadena vacía (no se patchea).
 */
async function resolveResponsableDisplayNames(
  auth: AdoCallerAuth,
  params: UpdateBacklogItemStateParams,
  responsableFields: readonly BacklogResponsableFieldConfig[],
): Promise<Map<string, string>> {
  const inputResponsables = params.responsables ?? {};
  const needDefaults = responsableFields.some(
    (config) =>
      config.defaultToCurrentUser &&
      !inputResponsables[config.referenceName]?.trim(),
  );

  let currentUserDisplayName: string | null = null;
  if (needDefaults) {
    const profile = await resolveAdoProfile(auth);
    currentUserDisplayName = profile?.displayName?.trim() || null;
  }

  const resolved = new Map<string, string>();
  for (const config of responsableFields) {
    const explicit = inputResponsables[config.referenceName]?.trim();
    if (explicit) {
      resolved.set(config.referenceName, explicit);
      continue;
    }
    if (config.defaultToCurrentUser && currentUserDisplayName) {
      resolved.set(config.referenceName, currentUserDisplayName);
    }
  }
  return resolved;
}

async function buildBacklogTransitionPatchOps(
  auth: AdoCallerAuth,
  params: UpdateBacklogItemStateParams,
  existingFields: Record<string, string | number | undefined> | undefined,
  _responsableFields: readonly BacklogResponsableFieldConfig[],
  resolvedResponsables: ReadonlyMap<string, string>,
): Promise<WorkItemFieldPatchOp[]> {
  const ops: WorkItemFieldPatchOp[] = [];

  const startDate = toWorkingDateKey(params.startDate);
  const targetDate = toWorkingDateKey(params.targetDate);
  if (startDate) {
    ops.push(
      ...buildScalarFieldPatchOps(existingFields, [
        { fieldName: "Microsoft.VSTS.Scheduling.StartDate", value: startDate },
      ]),
    );
  }
  if (targetDate) {
    ops.push(
      ...buildScalarFieldPatchOps(existingFields, [
        { fieldName: "Microsoft.VSTS.Scheduling.TargetDate", value: targetDate },
      ]),
    );
  }

  if (resolvedResponsables.size > 0) {
    const members = params.team?.trim()
      ? await listTeamMembers(auth, params.team.trim())
      : undefined;

    for (const [refName, displayName] of resolvedResponsables) {
      const patchValue = await resolveIdentityPatchValue(
        auth,
        displayName,
        params.team,
        members,
      );
      if (!patchValue) continue;
      ops.push(
        ...buildScalarFieldPatchOps(existingFields, [
          { fieldName: refName, value: patchValue },
        ]),
      );
    }
  }

  return ops;
}

export async function updateBacklogItemState(
  params: UpdateBacklogItemStateParams,
  auth: AdoCallerAuth,
): Promise<UpdateBacklogItemStateResult> {
  const state = params.state.trim();
  if (!state) {
    return { ok: false, status: 400, body: "El estado no puede estar vacío." };
  }

  const responsableFields = await resolveBacklogResponsableFields(auth);
  const backlogStates = await listBacklogItemStates(auth);

  const validationError = validateBacklogStateTransition(state, params, backlogStates, responsableFields.length, responsableFields);
  if (validationError) {
    return { ok: false, status: 400, body: validationError };
  }

  const base = `${adoProjectBase(auth)}/_apis/wit/workitems`;
  const api = "api-version=7.1";
  const headers: Record<string, string> = {
    Authorization: authHeader(auth),
    "Content-Type": "application/json-patch+json",
  };

  const getFields = [
    SYSTEM_STATE,
    SYSTEM_TAGS_FIELD,
    ...(await getBacklogItemFetchFieldNames(auth)),
  ].join(",");
  const getUrl = `${base}/${params.workItemId}?${api}&$fields=${encodeURIComponent(getFields)}`;
  const getRes = await adoFetch(auth, getUrl);

  if (!getRes.ok) {
    const body = await getRes.text();
    return {
      ok: false,
      status: getRes.status,
      body: body.slice(0, 500) || "No se pudo leer el work item antes de actualizar.",
    };
  }

  const wi = (await getRes.json()) as {
    fields?: Record<string, string | number | undefined>;
  };

  const resolvedResponsables = await resolveResponsableDisplayNames(
    auth,
    params,
    responsableFields,
  );

  const patchOps = await buildBacklogTransitionPatchOps(
    auth,
    params,
    wi.fields,
    responsableFields,
    resolvedResponsables,
  );

  if (params.tags !== undefined) {
    const existingTags =
      typeof wi.fields?.[SYSTEM_TAGS_FIELD] === "string"
        ? wi.fields[SYSTEM_TAGS_FIELD]
        : undefined;
    patchOps.push(buildWorkItemTagsPatchOp(existingTags, params.tags));
  } else if (params.workflowTag !== undefined) {
    const existingTags =
      typeof wi.fields?.[SYSTEM_TAGS_FIELD] === "string"
        ? wi.fields[SYSTEM_TAGS_FIELD]
        : undefined;
    patchOps.push(buildWorkflowTagPatchOp(existingTags, params.workflowTag));
  }

  patchOps.push({ op: "replace", path: `/fields/${SYSTEM_STATE}`, value: state });

  const patchUrl = `${base}/${params.workItemId}?${api}`;
  const patchRes = await adoFetch(auth, patchUrl, {
    method: "PATCH",
    headers,
    body: JSON.stringify(patchOps),
  });

  if (!patchRes.ok) {
    const body = await patchRes.text();
    return {
      ok: false,
      status: patchRes.status,
      body: body.slice(0, 500) || "No se pudo actualizar el estado del work item.",
    };
  }

  return { ok: true, state };
}
