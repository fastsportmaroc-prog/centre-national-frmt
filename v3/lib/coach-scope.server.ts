import "server-only";

import { cache } from "react";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { v3GetAcces, v3Peut } from "./acces.server";
import { V3_SCOPE_LIBRE, v3SeanceEstAMoi, type V3CoachScope } from "./coach-scope";
import { v3RoleFromSession } from "./roles.server";

/**
 * Portée du compte connecté sur le programme.
 * Restreint = compte au rôle Coach, hors propriétaire, sans l'autorisation « programme.autres ».
 * Les comptes administrateurs et le propriétaire ne sont jamais restreints (interfaces validées inchangées).
 */
export const v3CoachScope = cache(async (): Promise<V3CoachScope> => {
  const acces = await v3GetAcces();
  if (acces.proprietaire || !acces.userId) return V3_SCOPE_LIBRE;
  const user = await getAuthUserFromServer();
  const role = await v3RoleFromSession(user);
  if (role !== "coach") return V3_SCOPE_LIBRE;
  const [autresMod, autresSup] = await Promise.all([
    v3Peut("programme.autres", "modifier"),
    v3Peut("programme.autres", "supprimer"),
  ]);
  let coachId: string | null = null;
  const email = (acces.email ?? "").trim().toLowerCase();
  const admin = createSupabaseAdminClient();
  if (admin && email) {
    const { data } = await admin.from("entraineurs").select("id").ilike("email", email).limit(1).maybeSingle();
    coachId = (data?.id as string | undefined) ?? null;
  }
  // Décision direction : les coachs (accès accordé aux seules personnes concernées) modifient librement
  // le programme et les infrastructures. Le mode « mes séances uniquement » reste disponible mais désactivé.
  void autresMod; void autresSup;
  return { restreintModif: false, restreintSuppr: false, coachId };
});

export const V3_MSG_COACH_NON_LIE =
  "Votre compte n'est pas relié à une fiche entraîneur : demandez à l'administrateur de renseigner votre e-mail sur votre fiche.";

/** Refus si le coach restreint vise une séance qui n'est pas la sienne. */
export async function v3VerifierSeancePropre(seanceId: string, action: "modifier" | "supprimer"): Promise<string | null> {
  const scope = await v3CoachScope();
  const restreint = action === "modifier" ? scope.restreintModif : scope.restreintSuppr;
  if (!restreint) return null;
  if (!scope.coachId) return V3_MSG_COACH_NON_LIE;
  const supabase = await getSupabaseServerDataClient();
  const { data } = await supabase.from("app_seances").select("coach_id, coach2_id").eq("id", seanceId).maybeSingle();
  if (!data) return null;
  const mine = v3SeanceEstAMoi(scope, { coachId: data.coach_id as string | null, coach2Id: data.coach2_id as string | null });
  return mine ? null : action === "modifier"
    ? "Vous ne pouvez modifier que vos propres séances."
    : "Vous ne pouvez annuler que vos propres séances.";
}
