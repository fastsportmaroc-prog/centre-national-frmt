import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { V3Personne } from "./programme-types";
import { v3LogError } from "./log";

type PersonRow = {
  id: string;
  prenom: string | null;
  nom: string | null;
};

function toPersonnes(rows: PersonRow[] | null): V3Personne[] {
  return (rows ?? [])
    .map((row) => ({
      id: row.id,
      prenom: row.prenom ?? "",
      nom: row.nom ?? "",
    }))
    .sort((a, b) => `${a.prenom} ${a.nom}`.localeCompare(`${b.prenom} ${b.nom}`, "fr"));
}

async function loadPersonnes(table: "joueurs" | "entraineurs"): Promise<V3Personne[]> {
  if (!isSupabaseConfigured()) {
    v3LogError(table, "Supabase non configuré");
    return [];
  }

  const supabase = await getSupabaseServerDataClient();
  const first = await supabase.from(table).select("id, prenom, nom").order("prenom");
  if (!first.error) return toPersonnes(first.data as PersonRow[]);

  v3LogError(`${table} select`, first.error);

  const admin = createSupabaseAdminClient();
  if (!admin) return [];
  const adminRes = await admin.from(table).select("id, prenom, nom").order("prenom");
  if (adminRes.error) {
    v3LogError(`${table} select admin`, adminRes.error);
    return [];
  }
  return toPersonnes(adminRes.data as PersonRow[]);
}

export async function loadCatalogueJoueurs(): Promise<V3Personne[]> {
  return loadPersonnes("joueurs");
}

export async function loadCatalogueCoachs(): Promise<V3Personne[]> {
  return loadPersonnes("entraineurs");
}
