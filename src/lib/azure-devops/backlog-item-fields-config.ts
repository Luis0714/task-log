import type {
  BacklogResponsableFieldDto,
  BacklogResponsableFieldKey,
} from "@/lib/work-items/backlog-field-types";

export type BacklogResponsableFieldConfig = {
  /**
   * Identificador estable del campo. Para campos de env o de la configuración
   * global es el `referenceName` del campo, salvo roles legacy
   * (`maquetacion`/`integrador`/`qa`) que se mapean desde env vars.
   */
  key: BacklogResponsableFieldKey | string;
  referenceName: string;
  label: string;
  defaultToCurrentUser: boolean;
};

export const PBI_START_DATE_FIELD = "Microsoft.VSTS.Scheduling.StartDate";
export const PBI_TARGET_DATE_FIELD = "Microsoft.VSTS.Scheduling.TargetDate";

export const RESPONSABLE_ENV_KEYS: Record<BacklogResponsableFieldKey, string> = {
  maquetacion: "AZDO_PBI_FIELD_MAQUETACION",
  integrador: "AZDO_PBI_FIELD_INTEGRADOR",
  qa: "AZDO_PBI_FIELD_QA",
};

type LegacyRole = {
  key: BacklogResponsableFieldKey;
  label: string;
  defaultToCurrentUser: boolean;
};

const LEGACY_ROLES: ReadonlyArray<LegacyRole> = [
  {
    key: "maquetacion",
    label: "Responsable Maquetación",
    defaultToCurrentUser: true,
  },
  {
    key: "integrador",
    label: "Responsable Integrador",
    defaultToCurrentUser: true,
  },
  {
    key: "qa",
    label: "Responsable QA",
    defaultToCurrentUser: false,
  },
];

function readEnvReferenceName(envKey: string): string | null {
  const value = process.env[envKey]?.trim();
  return value || null;
}

/** Lee los 3 roles legacy desde las variables `AZDO_PBI_FIELD_*`. */
export function buildBacklogResponsableFieldsFromEnv(): BacklogResponsableFieldConfig[] {
  const fields: BacklogResponsableFieldConfig[] = [];

  for (const role of LEGACY_ROLES) {
    const envKey = RESPONSABLE_ENV_KEYS[role.key];
    const referenceName = readEnvReferenceName(envKey);
    if (!referenceName) continue;

    fields.push({
      key: role.key,
      referenceName,
      label: role.label,
      defaultToCurrentUser: role.defaultToCurrentUser,
    });
  }

  return fields;
}

export function toBacklogResponsableFieldDto(
  config: BacklogResponsableFieldConfig,
  source: "env" | "manual",
): BacklogResponsableFieldDto {
  const keyStr = String(config.key);
  const envKey =
    typeof config.key === "string" && (RESPONSABLE_ENV_KEYS as Record<string, string>)[config.key]
      ? (RESPONSABLE_ENV_KEYS as Record<string, string>)[config.key]!
      : null;
  return {
    key: keyStr,
    referenceName: config.referenceName,
    label: config.label,
    defaultToCurrentUser: config.defaultToCurrentUser,
    source,
    envKey,
  };
}
