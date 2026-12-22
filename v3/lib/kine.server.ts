import "server-only";

import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { v3GetAcces } from "./acces.server";
import { v3PeutClient } from "./modules";

/** Lecture : consultation du module accordée (kiné, propriétaire, ou responsable habilité). */
export async function kinePeutLire(module: "kine.planning" | "kine.dossiers"): Promise<boolean> {
  return v3PeutClient(await v3GetAcces(), module, "voir");
}

/** Écriture clinique : jamais le propriétaire (consultation seule), uniquement le professionnel habilité. */
export async function kinePeutEcrire(module: "kine.planning" | "kine.dossiers", action: "ajouter" | "modifier" | "supprimer"): Promise<boolean> {
  const acces = await v3GetAcces();
  if (acces.proprietaire) return false;
  return v3PeutClient(acces, module, action);
}

/** Journal d'audit (insertion par le serveur uniquement ; lisible par le propriétaire). */
export async function kineAudit(action: string, objet: string, objetId: string | null, joueurId: string | null) {
  try {
    const user = await getAuthUserFromServer();
    const admin = createSupabaseAdminClient();
    if (!admin) return;
    await admin.from("app_kine_audit").insert({ user_id: user?.id ?? null, action, objet, objet_id: objetId, joueur_id: joueurId });
  } catch {
    /* l'audit ne doit jamais bloquer le soin */
  }
}

export async function kineNomsJoueurs(ids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!ids.length) return map;
  const supabase = await getSupabaseServerDataClient();
  const { data } = await supabase.from("joueurs").select("id, prenom, nom").in("id", [...new Set(ids)]);
  for (const j of data ?? []) map.set(j.id as string, `${j.prenom ?? ""} ${String(j.nom ?? "").toUpperCase()}`.trim());
  return map;
}
