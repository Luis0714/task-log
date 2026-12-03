import "server-only";

import type { SavedConnectionTarget } from "@/lib/auth/server-state";
import { getTaskPilotSession, isIronSessionConfigured } from "@/lib/auth/session";
import { resolveAdoCaller } from "@/lib/azure-devops/resolve-auth";

export async function loadSettingsConnection(): Promise<SavedConnectionTarget | null> {
  const caller = await resolveAdoCaller();
  if (!caller) return null;

  const project = caller.project.trim();
  const organization = caller.organization.trim();
  if (!project || !organization) return null;

  let team: string | undefined;
  if (isIronSessionConfigured()) {
    const session = await getTaskPilotSession();
    const trimmedTeam = session.defaultTeam?.trim();
    if (trimmedTeam) team = trimmedTeam;
  }

  return {
    organization,
    project,
    ...(team ? { team } : {}),
  };
}
