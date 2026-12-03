import { ADO_FIELD_DEFAULTS } from "@/lib/azure-devops/ado-field-defaults";
import type { AdoProcessProfile } from "@/lib/azure-devops/process-profile-types";
import type { WorkItemFieldPatchOp } from "@/lib/azure-devops/work-item-patch";
import {
  buildWorkingDateTimeValue,
  toWorkingDateKey,
} from "@/lib/azure-devops/working-date-field";

export const DEFAULT_UPDATE_WORKING_TIME = "12:00";

const AREA_PATH = "System.AreaPath";
const ITERATION_PATH = "System.IterationPath";
const TITLE = "System.Title";
const SYSTEM_STATE = "System.State";
const ASSIGNED_TO = "System.AssignedTo";
const DESCRIPTION_FIELD = "System.Description";
const REOPENED_WORKING_DATE_FIELD = "Custom.ReOpenedWorkingDate";
const REOPENED_BOOLEAN_FIELD = "Custom.Reopenedboolean";

export type CreateTaskPatchOp =
  | WorkItemFieldPatchOp
  | {
      op: "add";
      path: "/relations/-";
      value: { rel: string; url: string };
    };

export type BuildCreateTaskPatchOpsInput = {
  title: string;
  hours: number;
  description: string;
  activity: string;
  sprintPath: string;
  pbiContext: { areaPath: string; iterationPath: string };
  pbiUrl: string;
  createState: string;
  assignedTo: string;
  processProfile: Pick<
    AdoProcessProfile,
    "originalEstimateField" | "remainingWorkField" | "activityField"
  >;
};

function pushIfField(
  ops: CreateTaskPatchOp[],
  field: string | null,
  value: string | number,
): void {
  if (!field) return;
  ops.push({ op: "add", path: `/fields/${field}`, value });
}

/**
 * Construye las operaciones JSON Patch para crear una Task en estado abierto (`To Do`).
 * No incluye `CompletedWork` ni `WorkingDate`, ya que son de solo lectura en `To Do`
 * y se escriben al transicionar la tarea en `updateWorkItemState`.
 */
export function buildCreateTaskPatchOps(
  input: BuildCreateTaskPatchOpsInput,
): CreateTaskPatchOp[] {
  const { pbiContext, processProfile } = input;
  const iterationPath = input.sprintPath.trim() || pbiContext.iterationPath;

  const ops: CreateTaskPatchOp[] = [
    { op: "add", path: `/fields/${TITLE}`, value: input.title.trim() },
    { op: "add", path: `/fields/${SYSTEM_STATE}`, value: input.createState },
    { op: "add", path: `/fields/${AREA_PATH}`, value: pbiContext.areaPath },
    { op: "add", path: `/fields/${ITERATION_PATH}`, value: iterationPath },
  ];

  pushIfField(
    ops,
    processProfile.originalEstimateField ?? ADO_FIELD_DEFAULTS.originalEstimateField,
    input.hours,
  );
  pushIfField(
    ops,
    processProfile.remainingWorkField ?? ADO_FIELD_DEFAULTS.remainingWorkField,
    0,
  );

  ops.push({
    op: "add",
    path: "/relations/-",
    value: { rel: "System.LinkTypes.Hierarchy-Reverse", url: input.pbiUrl },
  });

  pushIfField(
    ops,
    processProfile.activityField ?? ADO_FIELD_DEFAULTS.activityField,
    input.activity.trim(),
  );
  pushIfField(ops, DESCRIPTION_FIELD, input.description.trim());
  pushIfField(ops, ASSIGNED_TO, input.assignedTo.trim());

  return ops;
}

export type BuildUpdateTaskStatePatchOpsInput = {
  fields: Record<string, string | number | undefined> | undefined;
  params: {
    workingDate?: string;
    workingTime?: string;
    completedWork?: number;
    title?: string;
    description?: string;
    activity?: string;
    reopenedDate?: string;
  };
  state: string;
  processProfile: Pick<
    AdoProcessProfile,
    "workingDateField" | "timezone" | "completedWorkField" | "activityField"
  >;
};

function hasFieldValue(
  fields: Record<string, string | number | undefined> | undefined,
  fieldName: string,
): boolean {
  const value = fields?.[fieldName];
  return value !== undefined && value !== null && value !== "";
}

function isReopenedStateName(state: string): boolean {
  return state.trim().toLowerCase() === "reopened";
}

/**
 * Construye el PATCH directo para actualizar estado, fecha/hora de trabajo y campos
 * editables de una tarea en Azure DevOps.
 */
export function buildUpdateTaskStatePatchOps(
  input: BuildUpdateTaskStatePatchOpsInput,
): WorkItemFieldPatchOp[] {
  const { fields, params, state, processProfile } = input;
  const patchOps: WorkItemFieldPatchOp[] = [];

  if (params.workingDate) {
    const workingDateField = processProfile.workingDateField;
    const dateTimeValue = buildWorkingDateTimeValue(
      params.workingDate,
      params.workingTime?.trim() || DEFAULT_UPDATE_WORKING_TIME,
      processProfile.timezone,
    );
    patchOps.push({
      op: hasFieldValue(fields, workingDateField) ? "replace" : "add",
      path: `/fields/${workingDateField}`,
      value: dateTimeValue,
    });
  }

  if (
    params.completedWork !== undefined &&
    Number.isFinite(params.completedWork) &&
    processProfile.completedWorkField
  ) {
    const completedField = processProfile.completedWorkField;
    patchOps.push({
      op: hasFieldValue(fields, completedField) ? "replace" : "add",
      path: `/fields/${completedField}`,
      value: Math.round(params.completedWork * 100) / 100,
    });
  }

  if (params.title) {
    patchOps.push({ op: "replace", path: `/fields/${TITLE}`, value: params.title.trim() });
  }

  if (params.description !== undefined) {
    patchOps.push({
      op: "replace",
      path: `/fields/${DESCRIPTION_FIELD}`,
      value: params.description,
    });
  }

  if (params.activity) {
    const activityField = processProfile.activityField ?? ADO_FIELD_DEFAULTS.activityField;
    patchOps.push({
      op: "replace",
      path: `/fields/${activityField}`,
      value: params.activity.trim(),
    });
  }

  if (isReopenedStateName(state)) {
    const reopenedDate = params.reopenedDate ? toWorkingDateKey(params.reopenedDate) : null;
    if (reopenedDate) {
      patchOps.push({
        op: "replace",
        path: `/fields/${REOPENED_WORKING_DATE_FIELD}`,
        value: reopenedDate,
      });
    }
    patchOps.push({
      op: "replace",
      path: `/fields/${REOPENED_BOOLEAN_FIELD}`,
      value: 1,
    });
  }

  patchOps.push({ op: "replace", path: `/fields/${SYSTEM_STATE}`, value: state });
  return patchOps;
}
