import "server-only";

import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { AuthUser } from "@/lib/types/auth";
import { v3HasConsultationRole } from "./consultation-role";
import { v3LogError } from "./log";
import { v3RoleFromUser, type V3Role } from "./roles";

/** Rôle V3 : app_user_roles.consultation d'abord, sinon profiles.role. */
export async function v3RoleFromSession(user: AuthUser | null): Promise<V3Role> {
  if (!user) return "joueur";
  if (!isSupabaseConfigured()) return v3RoleFromUser(user);

  try {
    const supabase = await getSupabaseServerDataClient();
    if (await v3HasConsultationRole(supabase, user.id)) return "consultation";
  } catch (error) {
    v3LogError("v3RoleFromSession", error instanceof Error ? error.message : String(error));
  }

  return v3RoleFromUser(user);
}

export function v3PostLoginPath(): string {
  return "/v3/programme";
}
