"use server";

import { revalidatePath } from "next/cache";
import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { v3Peut } from "./acces.server";
import { v3NomComplet } from "./format";
import { v3LogError } from "./log";
import { compDate } from "./competition-types";

export type CompResult = { ok: boolean; error: string | null; id?: string | null; alertes?: string[] };

export type CompTournoiInput = {
  id?: string | null;
  nom: string;
  circuit: string;
  categorie: string;
  ville: string;
  paysCode: string;
  paysNom: string;
  lat: number | null;
  lng: number | null;
  debut: string;
  fin: string;
};

export type CompEncadrantInput = { entraineurId: string | null; nomLibre: string; role: string };

export type CompLigneInput = {
  id?: string | null;
  joueurId: string;
  coachId: string;
  depart: string;
  retourPrevu: string;
};

export type CompSaveInput = { tournoi: CompTournoiInput; lignes: CompLigneInput[]; note: string; encadrement: CompEncadrantInput[] };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const REFUS_AJOUT: CompResult = { ok: false, error: "Création de déplacement non autorisée pour ce compte." };
const REFUS_MAJ: CompResult = { ok: false, error: "Modification non autorisée pour ce compte." };

function revalider() {
  revalidatePath("/v3/competition");
  revalidatePath("/v3/presence");
  revalidatePath("/v3/logistique");
}

function erreurDb(msg: string): string {
  if (/app_comp_/.test(msg) && /does not exist|schema cache/.test(msg)) return "Tables En compétition absentes (migration 082).";
  if (/row-level security/.test(msg)) return "Action refusée par les permissions.";
  if (/app_comp_depl_unique|duplicate key/.test(msg)) return "Ce joueur est déjà inscrit à ce tournoi.";
  return msg;
}

/**
 * Détection d'incohérences : jamais bloquante, jamais destructrice.
 * Chevauchement avec d'autres déplacements, hébergement déjà réservé, séances d'entraînement programmées.
 */
export async function analyserConflitsAction(lignes: CompLigneInput[], tournoiId: string | null, tournoiDates?: { debut: string; fin: string } | null): Promise<string[]> {
  const alertes: string[] = [];
  try {
    const sb = await getSupabaseServerDataClient();
    const valides = lignes.filter((l) => l.joueurId && ISO.test(l.depart) && ISO.test(l.retourPrevu) && l.retourPrevu >= l.depart);
    if (!valides.length) return [];
    const ids = [...new Set(valides.map((l) => l.joueurId))];
    const [jr, dr, hr] = await Promise.all([
      sb.from("joueurs").select("id, prenom, nom").in("id", ids),
      sb.from("app_comp_deplacements").select("id, joueur_id, tournoi_id, date_depart, date_retour_prevue, date_retour_confirmee, app_comp_tournois(nom, date_debut, date_fin)").in("joueur_id", ids).eq("annule", false),
      sb.from("app_heb_sejours").select("joueur_id, date_arrivee, date_depart").in("joueur_id", ids),
    ]);
    const nom = new Map(((jr.data ?? []) as { id: string; prenom: string; nom: string }[]).map((j) => [j.id, v3NomComplet(j.prenom, j.nom)]));
    for (const l of valides) {
      const n = nom.get(l.joueurId) ?? "Joueur";
      for (const d of (dr.data ?? []) as unknown as { id: string; joueur_id: string; tournoi_id: string; date_depart: string; date_retour_prevue: string; date_retour_confirmee: string | null; app_comp_tournois: { nom: string; date_debut: string; date_fin: string } | null }[]) {
        if (d.joueur_id !== l.joueurId || d.id === l.id || (tournoiId && d.tournoi_id === tournoiId)) continue;
        const fin = d.date_retour_confirmee ?? d.date_retour_prevue;
        const t = d.app_comp_tournois;
        const nomT = t?.nom ?? "un autre déplacement";
        // Deux tournois simultanés : vraie incohérence.
        if (t && tournoiDates && t.date_debut <= tournoiDates.fin && t.date_fin >= tournoiDates.debut) {
          alertes.push(`${n} : déjà inscrit à « ${nomT} » (${compDate(t.date_debut)} → ${compDate(t.date_fin)}), qui se joue en même temps.`);
        } else if (d.date_depart <= l.retourPrevu && fin >= l.depart) {
          // Tournois successifs : le joueur reste en déplacement, ce n'est pas un conflit.
          alertes.push(`ℹ️ ${n} enchaîne avec « ${nomT} » : pas de retour au Centre entre les deux tournois (il reste absent de l'Effectif sans interruption).`);
        }
      }
      const heb = ((hr.data ?? []) as { joueur_id: string; date_arrivee: string; date_depart: string }[]).filter(
        (h) => h.joueur_id === l.joueurId && h.date_arrivee < l.retourPrevu && h.date_depart > l.depart,
      );
      if (heb.length) alertes.push(`${n} : hébergement au Centre déjà prévu pendant ce déplacement (${heb.length} séjour${heb.length > 1 ? "s" : ""}) — à ajuster dans Logistique.`);
      const { data: sj } = await sb.from("app_seance_joueurs").select("seance_id").eq("joueur_id", l.joueurId);
      const seanceIds = ((sj ?? []) as { seance_id: string }[]).map((x) => x.seance_id);
      if (seanceIds.length) {
        const { count } = await sb
          .from("app_seances")
          .select("id", { count: "exact", head: true })
          .in("id", seanceIds)
          .eq("annulee", false)
          .gte("date_seance", l.depart)
          .lt("date_seance", l.retourPrevu);
        if (count) alertes.push(`${n} : ${count} séance${count > 1 ? "s" : ""} d'entraînement programmée${count > 1 ? "s" : ""} pendant son absence.`);
      }
    }
  } catch (e) {
    v3LogError("analyserConflits", e instanceof Error ? e.message : String(e));
  }
  return alertes;
}

function valider(input: CompSaveInput): string | null {
  const t = input.tournoi;
  if (!t.nom.trim()) return "Indiquez le nom du tournoi.";
  if (!ISO.test(t.debut) || !ISO.test(t.fin) || t.fin < t.debut) return "Dates du tournoi invalides.";
  if (!input.lignes.length) return "Sélectionnez au moins un joueur.";
  const vus = new Set<string>();
  for (const l of input.lignes) {
    if (!l.joueurId) return "Joueur manquant.";
    if (vus.has(l.joueurId)) return "Un joueur est sélectionné deux fois.";
    vus.add(l.joueurId);
    if (!ISO.test(l.depart) || !ISO.test(l.retourPrevu)) return "Dates de départ et de retour obligatoires.";
    if (l.retourPrevu < l.depart) return "Le retour ne peut pas précéder le départ.";
    if (l.depart > t.debut) return "Le départ doit être au plus tard le premier jour du tournoi.";
  }
  return null;
}

export async function saveDeplacementsAction(input: CompSaveInput): Promise<CompResult> {
  const edition = input.lignes.some((l) => l.id);
  if (!(await v3Peut("competition", edition ? "modifier" : "ajouter"))) return edition ? REFUS_MAJ : REFUS_AJOUT;
  const err = valider(input);
  if (err) return { ok: false, error: err };
  try {
    const sb = await getSupabaseServerDataClient();
    const t = input.tournoi;
    const champs = {
      nom: t.nom.trim(),
      circuit: t.circuit || "Autre",
      categorie_tournoi: t.categorie.trim() || null,
      ville: t.ville.trim() || null,
      pays_code: t.paysCode || null,
      pays_nom: t.paysNom || null,
      lat: t.lat,
      lng: t.lng,
      date_debut: t.debut,
      date_fin: t.fin,
      updated_at: new Date().toISOString(),
    };
    let tournoiId = t.id ?? null;
    if (!tournoiId) {
      // Même tournoi déjà saisi (nom + date de début) : on le réutilise, on ne le duplique pas.
      const { data: existant } = await sb.from("app_comp_tournois").select("id").ilike("nom", champs.nom).eq("date_debut", t.debut).maybeSingle();
      tournoiId = (existant?.id as string | undefined) ?? null;
    }
    if (tournoiId) {
      const up = await sb.from("app_comp_tournois").update(champs).eq("id", tournoiId);
      if (up.error) return { ok: false, error: erreurDb(up.error.message) };
    } else {
      const ins = await sb.from("app_comp_tournois").insert(champs).select("id").single();
      if (ins.error || !ins.data) return { ok: false, error: erreurDb(ins.error?.message ?? "Tournoi non créé.") };
      tournoiId = ins.data.id as string;
    }

    let premierId: string | null = null;
    for (const l of input.lignes) {
      const ligne = {
        tournoi_id: tournoiId,
        joueur_id: l.joueurId,
        coach_id: l.coachId || null,
        date_depart: l.depart,
        date_retour_prevue: l.retourPrevu,
        updated_at: new Date().toISOString(),
      };
      let id = l.id ?? null;
      if (!id) {
        const { data: deja } = await sb.from("app_comp_deplacements").select("id").eq("tournoi_id", tournoiId).eq("joueur_id", l.joueurId).maybeSingle();
        id = (deja?.id as string | undefined) ?? null;
      }
      const r = id
        ? await sb.from("app_comp_deplacements").update({ ...ligne, annule: false }).eq("id", id).select("id").single()
        : await sb.from("app_comp_deplacements").insert(ligne).select("id").single();
      if (r.error || !r.data) return { ok: false, error: erreurDb(r.error?.message ?? "Déplacement non enregistré.") };
      premierId ??= r.data.id as string;
      const encErr = await remplacerEncadrement(sb, r.data.id as string, input.encadrement);
      if (encErr) return { ok: false, error: encErr };
      if (input.note.trim() && (await v3Peut("competition.interne", "modifier"))) {
        await sb.from("app_comp_notes").upsert({ deplacement_id: r.data.id, texte: input.note.trim(), updated_at: new Date().toISOString() });
      }
    }
    const alertes = await analyserConflitsAction(input.lignes, tournoiId, { debut: t.debut, fin: t.fin });
    revalider();
    return { ok: true, error: null, id: premierId, alertes };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    v3LogError("saveDeplacements", msg);
    return { ok: false, error: erreurDb(msg) };
  }
}

/** Remplace l'encadrement d'un déplacement par la liste saisie (dédoublonnée). */
async function remplacerEncadrement(sb: Awaited<ReturnType<typeof getSupabaseServerDataClient>>, deplId: string, liste: CompEncadrantInput[]): Promise<string | null> {
  const vus = new Set<string>();
  const lignes = [];
  for (const e of liste ?? []) {
    const nomLibre = e.entraineurId ? null : e.nomLibre.trim();
    if (!e.entraineurId && !nomLibre) continue;
    const cle = e.entraineurId ?? `libre:${(nomLibre ?? "").toLowerCase()}`;
    if (vus.has(cle)) continue;
    vus.add(cle);
    lignes.push({ deplacement_id: deplId, entraineur_id: e.entraineurId || null, nom_libre: nomLibre, role: e.role.trim() || "Coach" });
  }
  const del = await sb.from("app_comp_encadrement").delete().eq("deplacement_id", deplId);
  if (del.error) return /app_comp_encadrement/.test(del.error.message) ? "Table Encadrement absente (migration 083)." : erreurDb(del.error.message);
  if (!lignes.length) return null;
  const ins = await sb.from("app_comp_encadrement").insert(lignes);
  return ins.error ? erreurDb(ins.error.message) : null;
}

/** Remplace l'encadrement d'un déplacement existant (fiche détail). */
export async function majEncadrementAction(id: string, liste: CompEncadrantInput[]): Promise<CompResult> {
  if (!(await v3Peut("competition", "modifier"))) return REFUS_MAJ;
  try {
    const sb = await getSupabaseServerDataClient();
    const err = await remplacerEncadrement(sb, id, liste);
    if (err) return { ok: false, error: err };
    revalider();
    return { ok: true, error: null, id };
  } catch (e) {
    return { ok: false, error: erreurDb(e instanceof Error ? e.message : String(e)) };
  }
}

export type CompMajInput = {
  depart?: string;
  retourPrevu?: string;
  /** null = annuler la confirmation ; chaîne = confirmer le retour à cette date. */
  retourConfirme?: string | null;
  stade?: string;
  resultat?: string;
  coachId?: string;
  annule?: boolean;
};

/** Prolonger, confirmer le retour, renseigner le résultat, annuler / rétablir. */
export async function majDeplacementAction(id: string, patch: CompMajInput): Promise<CompResult> {
  if (!(await v3Peut("competition", "modifier"))) return REFUS_MAJ;
  const champs: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.depart !== undefined) {
    if (!ISO.test(patch.depart)) return { ok: false, error: "Date de départ invalide." };
    champs.date_depart = patch.depart;
  }
  if (patch.retourPrevu !== undefined) {
    if (!ISO.test(patch.retourPrevu)) return { ok: false, error: "Date de retour invalide." };
    champs.date_retour_prevue = patch.retourPrevu;
  }
  if (patch.retourConfirme !== undefined) {
    if (patch.retourConfirme !== null && !ISO.test(patch.retourConfirme)) return { ok: false, error: "Date de retour invalide." };
    champs.date_retour_confirmee = patch.retourConfirme;
  }
  if (patch.stade !== undefined) champs.stade = patch.stade.trim() || null;
  if (patch.resultat !== undefined) champs.dernier_resultat = patch.resultat.trim() || null;
  if (patch.coachId !== undefined) champs.coach_id = patch.coachId || null;
  if (patch.annule !== undefined) champs.annule = patch.annule;
  try {
    const sb = await getSupabaseServerDataClient();
    const { data: cur } = await sb.from("app_comp_deplacements").select("date_depart, date_retour_prevue").eq("id", id).maybeSingle();
    if (!cur) return { ok: false, error: "Déplacement introuvable ou non accessible." };
    const dep = (champs.date_depart as string | undefined) ?? (cur.date_depart as string);
    const ret = (champs.date_retour_prevue as string | undefined) ?? (cur.date_retour_prevue as string);
    if (ret < dep) return { ok: false, error: "Le retour ne peut pas précéder le départ." };
    const up = await sb.from("app_comp_deplacements").update(champs).eq("id", id);
    if (up.error) return { ok: false, error: erreurDb(up.error.message) };
    revalider();
    return { ok: true, error: null, id };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    v3LogError("majDeplacement", msg);
    return { ok: false, error: erreurDb(msg) };
  }
}

export async function saveNoteInterneAction(id: string, texte: string): Promise<CompResult> {
  if (!(await v3Peut("competition.interne", "modifier"))) return { ok: false, error: "Observations internes non autorisées pour ce compte." };
  try {
    const sb = await getSupabaseServerDataClient();
    const r = await sb.from("app_comp_notes").upsert({ deplacement_id: id, texte: texte.trim() || null, updated_at: new Date().toISOString() });
    if (r.error) return { ok: false, error: erreurDb(r.error.message) };
    revalider();
    return { ok: true, error: null, id };
  } catch (e) {
    return { ok: false, error: erreurDb(e instanceof Error ? e.message : String(e)) };
  }
}

export async function supprimerDeplacementAction(id: string): Promise<CompResult> {
  if (!(await v3Peut("competition", "supprimer"))) return { ok: false, error: "Suppression non autorisée pour ce compte." };
  try {
    const sb = await getSupabaseServerDataClient();
    const r = await sb.from("app_comp_deplacements").delete().eq("id", id);
    if (r.error) return { ok: false, error: erreurDb(r.error.message) };
    revalider();
    return { ok: true, error: null };
  } catch (e) {
    return { ok: false, error: erreurDb(e instanceof Error ? e.message : String(e)) };
  }
}
