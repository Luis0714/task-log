import { ADO_FIELD_DEFAULTS } from "@/lib/azure-devops/ado-field-defaults";
import type {
  AdoProcessProfile,
  AdoProcessProfileResponsableField,
} from "@/lib/azure-devops/process-profile-types";
import {
  buildWorkItemDateFieldNames,
  DEFAULT_WORKING_DATE_FIELD,
  resolveAdoTimeZone,
} from "@/lib/azure-devops/working-date-field";

export type ProjectFieldsConfig = {
  workingDateField: string;
  timezone: string;
  completedWorkField: string | null;
  originalEstimateField: string | null;
  remainingWorkField: string | null;
  activityField: string | null;
  taskWorkItemType: string;
  bugWorkItemType: string;
  backlogItemType: string;
  taskTodoState: string;
  taskDoneState: string;
  responsableFields: readonly AdoProcessProfileResponsableField[];
};

/**
 * Configuración global base de campos de Azure DevOps.
 * Se reutiliza para cualquier proyecto que no defina overrides específicos.
 */
export const DEFAULT_PROJECT_FIELDS_CONFIG: ProjectFieldsConfig = {
  workingDateField: DEFAULT_WORKING_DATE_FIELD,
  timezone: "America/Bogota",
  completedWorkField: ADO_FIELD_DEFAULTS.completedWorkField,
  originalEstimateField: ADO_FIELD_DEFAULTS.originalEstimateField,
  remainingWorkField: ADO_FIELD_DEFAULTS.remainingWorkField,
  activityField: ADO_FIELD_DEFAULTS.activityField,
  taskWorkItemType: ADO_FIELD_DEFAULTS.taskWorkItemType,
  bugWorkItemType: ADO_FIELD_DEFAULTS.bugWorkItemType,
  backlogItemType: ADO_FIELD_DEFAULTS.backlogItemType,
  taskTodoState: "To Do",
  taskDoneState: "Done",
  responsableFields: [],
};

/**
 * Configuración explícita de `referenceName` por proyecto en Azure DevOps.
 * Si un proyecto cambia sus campos o estados, solo se actualiza aquí.
 *
 * `Plataforma Virtual - NARP` agrupa los equipos:
 * - Plataforma Virtual - Studia LMS V2
 * - Equipo Landing page Kanoa (Portal Web)
 * - Kit de emociones
 */
export const PROJECT_FIELDS_CONFIG_BY_PROJECT: Readonly<
  Record<string, Partial<ProjectFieldsConfig>>
> = {
  "Plataforma Virtual - NARP": {
    workingDateField: "Custom.WorkingDate",
    completedWorkField: ADO_FIELD_DEFAULTS.completedWorkField,
    originalEstimateField: ADO_FIELD_DEFAULTS.originalEstimateField,
    remainingWorkField: ADO_FIELD_DEFAULTS.remainingWorkField,
    activityField: ADO_FIELD_DEFAULTS.activityField,
    taskWorkItemType: ADO_FIELD_DEFAULTS.taskWorkItemType,
    bugWorkItemType: ADO_FIELD_DEFAULTS.bugWorkItemType,
    backlogItemType: ADO_FIELD_DEFAULTS.backlogItemType,
    taskTodoState: "To Do",
    taskDoneState: "Done",
  },
};

function normalizeProjectKey(project: string): string {
  return project.trim().toLowerCase();
}

const NORMALIZED_PROJECT_CONFIGS = new Map<string, Partial<ProjectFieldsConfig>>(
  Object.entries(PROJECT_FIELDS_CONFIG_BY_PROJECT).map(([project, config]) => [
    normalizeProjectKey(project),
    config,
  ]),
);

export function resolveProjectFieldsConfig(project: string): ProjectFieldsConfig {
  const override = NORMALIZED_PROJECT_CONFIGS.get(normalizeProjectKey(project));
  return {
    ...DEFAULT_PROJECT_FIELDS_CONFIG,
    timezone: resolveAdoTimeZone(),
    ...override,
  };
}

export function buildProjectProcessProfile(project: string): AdoProcessProfile {
  const config = resolveProjectFieldsConfig(project);
  return {
    workingDateField: config.workingDateField,
    workingDateFieldSource: "default",
    workItemDateFieldNames: buildWorkItemDateFieldNames(config.workingDateField),
    timezone: config.timezone,
    completedWorkField: config.completedWorkField,
    originalEstimateField: config.originalEstimateField,
    remainingWorkField: config.remainingWorkField,
    activityField: config.activityField,
    taskWorkItemType: config.taskWorkItemType,
    bugWorkItemType: config.bugWorkItemType,
    backlogItemType: config.backlogItemType,
    taskTodoState: config.taskTodoState,
    taskDoneState: config.taskDoneState,
    responsableFields: config.responsableFields,
  };
}
