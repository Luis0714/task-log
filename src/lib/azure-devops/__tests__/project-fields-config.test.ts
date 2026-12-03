import { describe, expect, it } from "vitest";

import { ADO_FIELD_DEFAULTS } from "@/lib/azure-devops/ado-field-defaults";
import {
  buildProjectProcessProfile,
  resolveProjectFieldsConfig,
} from "@/lib/azure-devops/project-fields-config";
import {
  buildWorkingDateTimeValue,
  resolveWorkingDateKeyFromFields,
} from "@/lib/azure-devops/working-date-field";
import { resolveWorkingTimeFromFields } from "@/lib/date/ado-datetime";

describe("project-fields-config", () => {
  it("resuelve la configuración explícita de Plataforma Virtual - NARP con Custom.WorkingDate", () => {
    const config = resolveProjectFieldsConfig("Plataforma Virtual - NARP");

    expect(config.workingDateField).toBe("Custom.WorkingDate");
    expect(config.completedWorkField).toBe(ADO_FIELD_DEFAULTS.completedWorkField);
    expect(config.originalEstimateField).toBe(ADO_FIELD_DEFAULTS.originalEstimateField);
    expect(config.remainingWorkField).toBe(ADO_FIELD_DEFAULTS.remainingWorkField);
    expect(config.activityField).toBe(ADO_FIELD_DEFAULTS.activityField);
    expect(config.taskTodoState).toBe("To Do");
    expect(config.taskDoneState).toBe("Done");
  });

  it("resuelve el proyecto sin sensibilidad a mayúsculas ni espacios", () => {
    const config = resolveProjectFieldsConfig("  plataforma virtual - narp  ");
    expect(config.workingDateField).toBe("Custom.WorkingDate");
  });

  it("usa Custom.WorkingDate por defecto también para proyectos nuevos sin override", () => {
    const config = resolveProjectFieldsConfig("Otro Proyecto");
    expect(config.workingDateField).toBe("Custom.WorkingDate");
  });

  it("prioriza Custom.WorkingDate sobre StartDate al leer fecha y hora desde Azure", () => {
    const profile = buildProjectProcessProfile("Plataforma Virtual - NARP");
    expect(profile.workItemDateFieldNames[0]).toBe("Custom.WorkingDate");

    // Escenario real (#288914): StartDate tiene otra fecha/hora (13 nov 22:20),
    // pero Azure muestra Working Date = 11/11/2026 19:00 (2026-11-12T00:00:00Z).
    const fields = {
      "Microsoft.VSTS.Scheduling.StartDate": "2026-11-14T03:20:00.000Z",
      "Custom.WorkingDate": "2026-11-12T00:00:00.000Z",
    };

    expect(
      resolveWorkingDateKeyFromFields(fields, profile.workItemDateFieldNames, "America/Bogota"),
    ).toBe("2026-11-11");
    expect(
      resolveWorkingTimeFromFields(fields, profile.workingDateField, "America/Bogota"),
    ).toBe("19:00");
  });

  it("mantiene consistencia ida y vuelta de fecha y hora en mañana, tarde y noche (cruce de día UTC)", () => {
    const profile = buildProjectProcessProfile("Plataforma Virtual - NARP");
    const cases = [
      { date: "2026-11-30", time: "05:30", expectedUtc: "2026-11-30T10:30:00.000Z" },
      { date: "2026-11-30", time: "17:30", expectedUtc: "2026-11-30T22:30:00.000Z" },
      { date: "2026-11-30", time: "22:20", expectedUtc: "2026-12-01T03:20:00.000Z" },
    ];

    for (const testCase of cases) {
      const isoUtc = buildWorkingDateTimeValue(testCase.date, testCase.time, "America/Bogota");
      expect(isoUtc).toBe(testCase.expectedUtc);

      const fields = { [profile.workingDateField]: isoUtc };
      expect(
        resolveWorkingDateKeyFromFields(fields, profile.workItemDateFieldNames, "America/Bogota"),
      ).toBe(testCase.date);
      expect(
        resolveWorkingTimeFromFields(fields, profile.workingDateField, "America/Bogota"),
      ).toBe(testCase.time);
    }
  });
});
