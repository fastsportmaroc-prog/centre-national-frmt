import "server-only";
import { v3NomComplet, v3NomLibre } from "./format";

import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { v3LogError } from "./log";
import { loadAbsencesEffectif } from "./competition.server";
import { v3FusionnerPresences, type V3Presence, type V3PresenceLoad } from "./presence-types";

type Row = Record<string, unknown>;
const nomDe = (r: Row | null | undefined) => (r && (r.prenom || r.nom) ? v3NomComplet(String(r.prenom ?? ""), String(r.nom ?? "")) : "");

/** Présences des 4 derniers mois et à venir (source : table app_presences, indépendante de l'hébergement). */
export async function loadPresences(withOptions: boolean): Promise<V3PresenceLoad> {
  const vide: V3PresenceLoad = { ready: false, error: null, presences: [], joueursOptions: [], staffOptions: [] };
  if (!isSupabaseConfigured()) return { ...vide, error: "Supabase non configuré." };
  try {
    const sb = await getSupabaseServerDataClient();
    const depuis = new Date();
    depuis.setDate(depuis.getDate() - 120);
    const depuisIso = depuis.toISOString().slice(0, 10);
    const { data, error } = await sb
      .from("app_presences")
      .select(
        "id, type, joueur_id, entraineur_id, nom_libre, fonction, date_arrivee, date_depart, note, source, joueurs(prenom, nom, photo_url, categorie_age), entraineurs(prenom, nom, photo_url, specialite)",
      )
      .or(`date_depart.is.null,date_depart.gte.${depuisIso}`)
      .order("date_arrivee");
    if (error) {
      v3LogError("app_presences", error.message);
      if (/app_presences/.test(error.message)) return { ...vide, error: "Table Présence absente (migration 071)." };
      return { ...vide, error: "Impossible de charger les présences." };
    }
    const presences: V3Presence[] = ((data ?? []) as Row[]).map((r) => {
      const j = r.joueurs as Row | null;
      const e = r.entraineurs as Row | null;
      const nom = nomDe(j) || nomDe(e) || v3NomLibre(String(r.nom_libre ?? "")) || "Sans nom";
      const key = r.joueur_id ? `j:${r.joueur_id}` : r.entraineur_id ? `e:${r.entraineur_id}` : `l:${nom.toLowerCase()}`;
      return {
        id: r.id as string,
        type: r.type as V3Presence["type"],
        personneKey: key,
        joueurId: (r.joueur_id as string) ?? null,
        entraineurId: (r.entraineur_id as string) ?? null,
        nomLibre: (r.nom_libre as string) ?? null,
        nom,
        photoUrl: ((j?.photo_url ?? e?.photo_url) as string | null) ?? null,
        fonction: (r.fonction as string) ?? ((e?.specialite as string | null) ?? null),
        categorie: (j?.categorie_age as string | null) ?? null,
        dateArrivee: r.date_arrivee as string,
        dateDepart: (r.date_depart as string) ?? null,
        note: (r.note as string) ?? null,
        source: (r.source as string) ?? "manuel",
      };
    });
    // Lettres d'hébergement + billets + saisies : une personne n'est comptée qu'une fois par période.
    const fusionnees = v3FusionnerPresences(presences);

    // Déplacements en compétition : un joueur absent n'est jamais compté présent, et l'absence est justifiée.
    const competitions = await loadAbsencesEffectif();
    for (const p of fusionnees) {
      if (!p.joueurId) continue;
      const abs = competitions.filter((c) => c.joueurId === p.joueurId);
      if (abs.length) {
        p.absences = abs.map((c) => ({ debut: c.debut, fin: c.fin, destination: c.destination, motif: c.motif, retourPrevu: c.retourPrevu, confirme: Boolean(c.retourConfirme) }));
      }
    }

    let joueursOptions: V3PresenceLoad["joueursOptions"] = [];
    let staffOptions: V3PresenceLoad["staffOptions"] = [];
    if (withOptions) {
      const [jr, er] = await Promise.all([
        sb.from("joueurs").select("id, prenom, nom").order("prenom"),
        sb.from("entraineurs").select("id, prenom, nom, specialite").order("prenom"),
      ]);
      joueursOptions = ((jr.data ?? []) as Row[]).map((r) => ({ id: r.id as string, nom: nomDe(r) }));
      staffOptions = ((er.data ?? []) as Row[]).map((r) => ({
        id: r.id as string,
        nom: nomDe(r),
        fonction: (r.specialite as string) ?? null,
      }));
    }
    return { ready: true, error: null, presences: fusionnees, joueursOptions, staffOptions, competitions };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    v3LogError("loadPresences", msg);
    return { ...vide, error: msg };
  }
}
