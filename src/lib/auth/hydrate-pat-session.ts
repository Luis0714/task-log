import "server-only";

import { fetchCurrentAdoProfile } from "@/lib/azure-devops/profile";
import { applyContextDefaultsToSession } from "@/lib/auth/apply-context-defaults-to-session";
import type { TaskPilotSessionData } from "@/lib/auth/session";
import { clearSessionCredentials } from "@/lib/auth/session";

export type PatSessionInput = {
  pat: string;
  organization: string;
  project: string;
  team?: string;
  taskPilotUserId: string;
};

export async function hydratePatSession(
  session: TaskPilotSessionData,
  input: PatSessionInput,
): Promise<void> {
  const organization = input.organization.trim();
  const project = input.project.trim();
  const pat = input.pat.trim();
  const trimmedTeam = input.team?.trim();

  clearSessionCredentials(session);
  session.sessionAuthMethod = "pat";
  session.taskPilotUserId = input.taskPilotUserId;
  session.defaultOrg = organization;
  session.defaultProject = project;
  session.defaultTeam = trimmedTeam || undefined;

  await applyContextDefaultsToSession(session);

  const caller = { mode: "pat" as const, organization, project, pat };
  const profile = await fetchCurrentAdoProfile(caller);
  if (profile) {
    session.adoProfile = profile;
  }
}