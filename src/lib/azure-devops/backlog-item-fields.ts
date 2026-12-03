import "server-only";

import {
  buildBacklogResponsableFieldsFromEnv,
  PBI_START_DATE_FIELD,
  PBI_TARGET_DATE_FIELD,
  toBacklogResponsableFieldDto,
  type BacklogResponsableFieldConfig,
} from "@/lib/azure-devops/backlog-item-fields-config";
import { resolveProjectFieldsConfig } from "@/lib/azure-devops/project-fields-config";
import type { AdoCallerAuth } from "@/lib/azure-devops/resolve-auth";
import { resolveBacklogWorkItemTypeName } from "@/lib/azure-devops/work-item-type-states";
import type { AdoBacklogFieldsResponseDto } from "@/lib/schemas/ado-backlog-fields";

export type { BacklogResponsableFieldConfig } from "@/lib/azure-devops/backlog-item-fields-config";
export {
  PBI_START_DATE_FIELD,
  PBI_TARGET_DATE_FIELD,
  RESPONSABLE_ENV_KEYS,
} from "@/lib/azure-devops/backlog-item-fields-config";

type ResponsableSources = {
  configured: readonly BacklogResponsableFieldConfig[];
  fromEnv: readonly BacklogResponsableFieldConfig[];
};

/**
 * Responsables del proyecto, sin descubrimiento en Azure DevOps.
 * - `configured`: configuración global por proyecto (`project-fields-config.ts`).
 * - `fromEnv`: variables `AZDO_PBI_FIELD_*` cuyo `referenceName` no está ya en `configured`.
 */
function listResponsableSources(projectName: string): ResponsableSources {
  const configured = resolveProjectFieldsConfig(projectName).responsableFields.map((field) => ({
    key: field.key,
    referenceName: field.referenceName,
    label: field.label,
    defaultToCurrentUser: field.defaultToCurrentUser,
  }));
  const configuredRefs = new Set(configured.map((field) => field.referenceName));
  const fromEnv = buildBacklogResponsableFieldsFromEnv().filter(
    (field) => !configuredRefs.has(field.referenceName),
  );
  return { configured, fromEnv };
}

export async function resolveBacklogResponsableFields(
  auth: AdoCallerAuth,
): Promise<readonly BacklogResponsableFieldConfig[]> {
  const { configured, fromEnv } = listResponsableSources(auth.project);
  return [...configured, ...fromEnv];
}

export async function getBacklogItemFetchFieldNames(
  auth: AdoCallerAuth,
): Promise<readonly string[]> {
  const responsables = await resolveBacklogResponsableFields(auth);
  return [
    PBI_START_DATE_FIELD,
    PBI_TARGET_DATE_FIELD,
    ...responsables.map((field) => field.referenceName),
  ];
}

export async function getBacklogFieldsMetadata(
  auth: AdoCallerAuth,
  workItemType?: string,
): Promise<AdoBacklogFieldsResponseDto> {
  const { configured, fromEnv } = listResponsableSources(auth.project);

  return {
    workItemType: workItemType ?? resolveBacklogWorkItemTypeName(),
    fields: [
      ...configured.map((field) => toBacklogResponsableFieldDto(field, "manual")),
      ...fromEnv.map((field) => toBacklogResponsableFieldDto(field, "env")),
    ],
  };
}
