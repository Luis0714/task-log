import "server-only";

import { cache } from "react";

import type { AdoProcessProfile } from "@/lib/azure-devops/process-profile-types";
import { buildProjectProcessProfile } from "@/lib/azure-devops/project-fields-config";
import type { AdoCallerAuth } from "@/lib/azure-devops/resolve-auth";

export async function buildProcessProfileForAuth(auth: AdoCallerAuth): Promise<AdoProcessProfile> {
  return buildProjectProcessProfile(auth.project);
}

/**
 * Perfil ADO para el proyecto actual resuelto desde la configuración global.
 * React cache() deduplica dentro de cada request.
 */
export const resolveProcessProfile = cache(
  async (auth: AdoCallerAuth): Promise<AdoProcessProfile> => {
    return buildProcessProfileForAuth(auth);
  },
);
