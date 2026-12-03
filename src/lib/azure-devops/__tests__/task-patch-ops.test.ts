import { describe, expect, it } from "vitest";

import { buildProjectProcessProfile } from "@/lib/azure-devops/project-fields-config";
import {
  buildCreateTaskPatchOps,
  buildUpdateTaskStatePatchOps,
} from "@/lib/azure-devops/task-patch-ops";

const PROFILE = buildProjectProcessProfile("Plataforma Virtual - NARP");

describe("buildCreateTaskPatchOps", () => {
  it("envía los campos obligatorios en To Do y omite CompletedWork y WorkingDate", () => {
    const ops = buildCreateTaskPatchOps({
      title: "Desarrollo de la historia de usuario",
      hours: 8,
      description: "Desarrollando nueva funcionalidad",
      activity: "Development",
      sprintPath: "Plataforma Virtual - NARP\\Sprint 27",
      pbiContext: {
        areaPath: "Plataforma Virtual - NARP\\Plataforma Virtual - Studia LMS V2",
        iterationPath: "Plataforma Virtual - NARP\\Sprint 27",
      },
      pbiUrl: "https://dev.azure.com/org/_apis/wit/workitems/287275",
      createState: "To Do",
      assignedTo: "Luis Andres Martinez Estremor <luis@example.com>",
      processProfile: PROFILE,
    });

    const paths = ops.map((op) => op.path);
    expect(paths).toContain("/fields/System.Title");
    expect(paths).toContain("/fields/System.State");
    expect(paths).toContain("/fields/System.AreaPath");
    expect(paths).toContain("/fields/System.IterationPath");
    expect(paths).toContain("/fields/Microsoft.VSTS.Scheduling.OriginalEstimate");
    expect(paths).toContain("/fields/Microsoft.VSTS.Scheduling.RemainingWork");
    expect(paths).toContain("/fields/Microsoft.VSTS.Common.Activity");
    expect(paths).toContain("/fields/System.Description");
    expect(paths).toContain("/fields/System.AssignedTo");
    expect(paths).toContain("/relations/-");

    // Bloqueados (solo lectura) en To Do:
    expect(paths).not.toContain("/fields/Custom.WorkingDate");
    expect(paths).not.toContain("/fields/Microsoft.VSTS.Scheduling.CompletedWork");
    expect(paths).not.toContain("/fields/Microsoft.VSTS.Scheduling.StartDate");
  });
});

describe("buildUpdateTaskStatePatchOps", () => {
  it("escribe Custom.WorkingDate en ISO UTC con op=add cuando la tarea recién se creó", () => {
    const ops = buildUpdateTaskStatePatchOps({
      fields: { "System.State": "To Do" },
      params: {
        workingDate: "2026-11-30",
        workingTime: "05:30",
        completedWork: 8,
      },
      state: "Done",
      processProfile: PROFILE,
    });

    expect(ops).toEqual([
      {
        op: "add",
        path: "/fields/Custom.WorkingDate",
        value: "2026-11-30T10:30:00.000Z",
      },
      {
        op: "add",
        path: "/fields/Microsoft.VSTS.Scheduling.CompletedWork",
        value: 8,
      },
      {
        op: "replace",
        path: "/fields/System.State",
        value: "Done",
      },
    ]);
  });

  it("actualiza Custom.WorkingDate con op=replace cuando la tarea ya tenía fecha en Azure", () => {
    const ops = buildUpdateTaskStatePatchOps({
      fields: {
        "System.State": "Done",
        "Custom.WorkingDate": "2026-11-12T00:00:00.000Z",
        "Microsoft.VSTS.Scheduling.CompletedWork": 8,
      },
      params: {
        workingDate: "2026-11-13",
        workingTime: "17:30",
        completedWork: 6.5,
      },
      state: "Done",
      processProfile: PROFILE,
    });

    expect(ops).toEqual([
      {
        op: "replace",
        path: "/fields/Custom.WorkingDate",
        value: "2026-11-13T22:30:00.000Z",
      },
      {
        op: "replace",
        path: "/fields/Microsoft.VSTS.Scheduling.CompletedWork",
        value: 6.5,
      },
      {
        op: "replace",
        path: "/fields/System.State",
        value: "Done",
      },
    ]);
  });

  it("usa la hora fallback 12:00 (17:00 UTC en Colombia) si workingTime no viene", () => {
    const ops = buildUpdateTaskStatePatchOps({
      fields: {},
      params: { workingDate: "2026-11-30" },
      state: "Done",
      processProfile: PROFILE,
    });

    expect(ops[0]).toEqual({
      op: "add",
      path: "/fields/Custom.WorkingDate",
      value: "2026-11-30T17:00:00.000Z",
    });
  });

  it("convierte correctamente horas nocturnas que cruzan al día siguiente en UTC", () => {
    const ops = buildUpdateTaskStatePatchOps({
      fields: { "Custom.WorkingDate": "2026-11-29T15:00:00.000Z" },
      params: { workingDate: "2026-11-30", workingTime: "22:20" },
      state: "Done",
      processProfile: PROFILE,
    });

    expect(ops[0]).toEqual({
      op: "replace",
      path: "/fields/Custom.WorkingDate",
      value: "2026-12-01T03:20:00.000Z",
    });
  });
});
