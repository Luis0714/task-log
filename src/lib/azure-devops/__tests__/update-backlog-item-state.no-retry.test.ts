import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/azure-devops/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/azure-devops/client")>(
    "@/lib/azure-devops/client",
  );
  return {
    ...actual,
    adoFetch: vi.fn(),
    adoProjectBase: vi.fn(() => "https://dev.azure.com/o/p"),
    adoAuthHeader: vi.fn(() => "h"),
  };
});
vi.mock("@/lib/azure-devops/backlog-item-fields", () => ({
  resolveBacklogResponsableFields: vi.fn(),
  getBacklogItemFetchFieldNames: vi.fn(async () => []),
}));
vi.mock("@/lib/azure-devops/validate-backlog-transition", () => ({
  validateBacklogStateTransition: vi.fn(() => null),
}));
vi.mock("@/lib/azure-devops/resolve-identity-patch-value", () => ({
  resolveIdentityPatchValue: vi.fn(async (_auth: unknown, displayName: string) => displayName),
}));
vi.mock("@/lib/azure-devops/work-item-type-states", () => ({
  listTeamMembers: vi.fn(async () => []),
  listBacklogItemStates: vi.fn(async () => []),
}));
vi.mock("@/lib/auth/resolve-ado-profile", () => ({
  resolveAdoProfile: vi.fn(async () => null),
}));
vi.mock("@/lib/work-items/patch-user-story-workflow-tag", () => ({
  buildWorkItemTagsPatchOp: vi.fn(() => null),
  buildWorkflowTagPatchOp: vi.fn(() => null),
  SYSTEM_TAGS_FIELD: "System.Tags",
}));

import * as client from "@/lib/azure-devops/client";
import * as backlogItemFields from "@/lib/azure-devops/backlog-item-fields";
import type { AdoCallerAuth } from "@/lib/azure-devops/resolve-auth";
import { updateBacklogItemState } from "@/lib/azure-devops/update-backlog-item-state";

const auth: AdoCallerAuth = { mode: "pat", organization: "o", project: "p", pat: "t" };

const QA_RESPONSABLE = {
  key: "Custom.ResponsableQA",
  referenceName: "Custom.ResponsableQA",
  label: "Responsable QA",
  defaultToCurrentUser: false,
};

describe("updateBacklogItemState — sin reintentos", () => {
  beforeEach(() => {
    vi.mocked(backlogItemFields.resolveBacklogResponsableFields).mockResolvedValue([QA_RESPONSABLE]);
  });
  afterEach(() => vi.mocked(client.adoFetch).mockReset());

  it("devuelve el rechazo de Azure tal cual y hace solo GET + un PATCH", async () => {
    const fetchMock = vi.mocked(client.adoFetch);
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ fields: {} }), { status: 200 }))
      .mockResolvedValueOnce(new Response("TF401320: regla de campo", { status: 400 }));

    const result = await updateBacklogItemState(
      {
        workItemId: 1,
        state: "QA",
        responsables: { "Custom.ResponsableQA": "QA" },
      },
      auth,
    );

    expect(result).toEqual({ ok: false, status: 400, body: "TF401320: regla de campo" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
