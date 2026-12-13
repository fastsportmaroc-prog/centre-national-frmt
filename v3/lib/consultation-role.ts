import type { SupabaseClient } from "@supabase/supabase-js";

/** True si public.app_user_roles.role = consultation pour cet utilisateur. */
export async function v3HasConsultationRole(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from("app_user_roles")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return false;
  return data?.role === "consultation";
}
