import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/azure-devops/client", () => ({
  adoFetch: vi.fn(),
  adoProjectBase: vi.fn(() => "https://dev.azure.com/o/p"),
  adoAuthHeader: vi.fn(() => "h"),
}));

vi.mock("@/lib/azure-devops/project-fields-config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/azure-devops/project-fields-config")>();
  return {
    ...actual,
    resolveProjectFieldsConfig: vi.fn(actual.resolveProjectFieldsConfig),
  };
});

import * as client from "@/lib/azure-devops/client";
import {
  getBacklogFieldsMetadata,
  resolveBacklogResponsableFields,
} from "@/lib/azure-devops/backlog-item-fields";
import {
  DEFAULT_PROJECT_FIELDS_CONFIG,
  resolveProjectFieldsConfig,
} from "@/lib/azure-devops/project-fields-config";
import type { AdoCallerAuth } from "@/lib/azure-devops/resolve-auth";

const auth: AdoCallerAuth = { mode: "pat", organization: "o", project: "Proyecto X", pat: "t" };

const RESPONSABLE_ENV_VARS = [
  "AZDO_PBI_FIELD_MAQUETACION",
  "AZDO_PBI_FIELD_INTEGRADOR",
  "AZDO_PBI_FIELD_QA",
] as const;

const GLOBAL_QA = {
  key: "Custom.ResponsableQA",
  referenceName: "Custom.ResponsableQA",
  label: "Responsable QA",
  defaultToCurrentUser: false,
};

const savedEnv: Partial<Record<(typeof RESPONSABLE_ENV_VARS)[number], string | undefined>> = {};

beforeEach(() => {
  for (const name of RESPONSABLE_ENV_VARS) {
    savedEnv[name] = process.env[name];
    delete process.env[name];
  }
  vi.mocked(client.adoFetch).mockReset();
  vi.mocked(resolveProjectFieldsConfig).mockReturnValue(DEFAULT_PROJECT_FIELDS_CONFIG);
});

afterEach(() => {
  for (const name of RESPONSABLE_ENV_VARS) {
    const previous = savedEnv[name];
    if (previous === undefined) delete process.env[name];
    else process.env[name] = previous;
  }
});

describe("resolveBacklogResponsableFields", () => {
  it("devuelve [] sin configuración global ni variables de entorno", async () => {
    expect(await resolveBacklogResponsableFields(auth)).toEqual([]);
  });

  it("combina la configuración global con las variables de entorno sin duplicar referenceName", async () => {
    vi.mocked(resolveProjectFieldsConfig).mockReturnValue({
      ...DEFAULT_PROJECT_FIELDS_CONFIG,
      responsableFields: [GLOBAL_QA],
    });
    process.env.AZDO_PBI_FIELD_QA = "Custom.ResponsableQA";
    process.env.AZDO_PBI_FIELD_INTEGRADOR = "Custom.ResponsableIntegrador";

    const fields = await resolveBacklogResponsableFields(auth);

    expect(fields.map((field) => field.referenceName)).toEqual([
      "Custom.ResponsableQA",
      "Custom.ResponsableIntegrador",
    ]);
  });

  it("no consulta Azure DevOps para descubrir campos", async () => {
    process.env.AZDO_PBI_FIELD_QA = "Custom.ResponsableQA";

    await resolveBacklogResponsableFields(auth);

    expect(client.adoFetch).not.toHaveBeenCalled();
  });
});

describe("getBacklogFieldsMetadata", () => {
  it("marca el origen de cada responsable: configuración global o env", async () => {
    vi.mocked(resolveProjectFieldsConfig).mockReturnValue({
      ...DEFAULT_PROJECT_FIELDS_CONFIG,
      responsableFields: [GLOBAL_QA],
    });
    process.env.AZDO_PBI_FIELD_INTEGRADOR = "Custom.ResponsableIntegrador";

    const metadata = await getBacklogFieldsMetadata(auth, "Product Backlog Item");

    expect(metadata.workItemType).toBe("Product Backlog Item");
    expect(metadata.fields.map((field) => [field.referenceName, field.source])).toEqual([
      ["Custom.ResponsableQA", "manual"],
      ["Custom.ResponsableIntegrador", "env"],
    ]);
    expect(client.adoFetch).not.toHaveBeenCalled();
  });
});
