import "server-only";

import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { v3GetAcces } from "./acces.server";
import { v3NomComplet } from "./format";
import { jrDemandes } from "./joueur.server";
import type { AccesHebergement, Demande } from "./joueur-types";

export type DemandeLog = Demande & { acces: AccesHebergement | null; ligneStatutLettre: string | null; ligneLettreRef: string | null };
export type DemandesLogLoad = { ready: boolean; error: string | null; demandes: DemandeLog[] };

/** Réservé au compte propriétaire (même règle que l'espace Logistique). */
export async function loadDemandesLogistique(): Promise<DemandesLogLoad> {
  const acces = await v3GetAcces();
  if (!acces.proprietaire) return { ready: false, error: "Accès réservé.", demandes: [] };
  try {
    const sb = await getSupabaseServerDataClient();
    const { data: js } = await sb.from("joueurs").select("id, prenom, nom, categorie_age");
    const noms = new Map<string, { nom: string; categorie: string | null }>();
    for (const j of js ?? []) noms.set(String(j.id), { nom: v3NomComplet(j.prenom as string, j.nom as string), categorie: (j.categorie_age as string | null) ?? null });
    const demandes = await jrDemandes(null, noms);
    const ids = demandes.map((d) => d.id);
    const ligneIds = demandes.map((d) => d.lettreLigneId).filter(Boolean) as string[];
    const [accR, ligR] = await Promise.all([
      ids.length ? sb.from("app_jr_acces_heb").select("*").in("demande_id", ids) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
      ligneIds.length ? sb.from("app_log_lettre_lignes").select("id, lettre_id, app_log_lettres(reference, statut)").in("id", ligneIds) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    ]);
    const accParDem = new Map<string, AccesHebergement>();
    for (const r of (accR.data ?? []) as Record<string, unknown>[]) {
      accParDem.set(String(r.demande_id), {
        id: String(r.id), demandeId: String(r.demande_id), sejourId: (r.sejour_id as string | null) ?? null, etablissement: (r.etablissement as string | null) ?? null,
        chambre: (r.chambre as string | null) ?? null, code: (r.code_acces as string | null) ?? null, consignes: (r.consignes as string | null) ?? null,
        dateArrivee: String(r.date_arrivee), dateDepart: String(r.date_depart), nuitees: 0, version: Number(r.version ?? 1), updatedAt: String(r.updated_at),
      });
    }
    const lig = new Map<string, { statut: string | null; ref: string | null }>();
    for (const r of (ligR.data ?? []) as Record<string, unknown>[]) {
      const l = r.app_log_lettres as { reference?: string; statut?: string } | null;
      lig.set(String(r.id), { statut: l?.statut ?? null, ref: l?.reference ?? null });
    }
    return {
      ready: true,
      error: null,
      demandes: demandes.map((d) => ({ ...d, acces: accParDem.get(d.id) ?? null, ligneStatutLettre: d.lettreLigneId ? lig.get(d.lettreLigneId)?.statut ?? null : null, ligneLettreRef: d.lettreLigneId ? lig.get(d.lettreLigneId)?.ref ?? null : null })),
    };
  } catch (e) {
    return { ready: false, error: e instanceof Error ? e.message : String(e), demandes: [] };
  }
}
