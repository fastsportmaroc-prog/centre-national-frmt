import "server-only";

import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { AuthUser } from "@/lib/types/auth";

/** Lecture seule : lie le compte au joueur par email (pas de colonne profiles.joueur_id). */
export async function resolveV3JoueurId(user: AuthUser | null): Promise<string | null> {
  if (!user || !isSupabaseConfigured()) return null;
  const supabase = await getSupabaseServerDataClient();
  const email = user.email?.trim();
  if (!email) return null;

  const { data } = await supabase.from("joueurs").select("id").ilike("email", email).limit(2);
  if (data?.length === 1) return data[0]!.id as string;

  const prenom = user.prenom?.trim();
  const nom = user.nom?.trim();
  if (prenom && nom) {
    const byName = await supabase
      .from("joueurs")
      .select("id")
      .ilike("prenom", prenom)
      .ilike("nom", nom)
      .limit(2);
    if (byName.data?.length === 1) return byName.data[0]!.id as string;
  }

  return null;
}
