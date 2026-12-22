import "server-only";

import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { v3GetAcces } from "./acces.server";
import { v3NomComplet } from "./format";
import { v3LogError } from "./log";
import { v3PeutClient } from "./modules";
import {
  COMP_DROITS_VIDES,
  compAbsence,
  compEnchainer,
  compDestination,
  compStatut,
  type CompAbsenceEffectif,
  type CompDepl,
  type CompEncadrant,
  type CompDroits,
  type CompLoad,
  type CompTournoi,
} from "./competition-types";

type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null || v === "" ? null : String(v));
const num = (v: unknown) => (v == null || v === "" ? null : Number(v));

export function compToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Casablanca" });
}

export async function compDroits(): Promise<CompDroits> {
  const a = await v3GetAcces();
  return {
    voir: v3PeutClient(a, "competition", "voir"),
    ajouter: v3PeutClient(a, "competition", "ajouter"),
    modifier: v3PeutClient(a, "competition", "modifier"),
    supprimer: v3PeutClient(a, "competition", "supprimer"),
    interneVoir: v3PeutClient(a, "competition.interne", "voir"),
    interneModifier: v3PeutClient(a, "competition.interne", "modifier"),
  };
}

function tournoiDe(r: Row): CompTournoi {
  return {
    id: r.id as string,
    nom: String(r.nom ?? ""),
    circuit: String(r.circuit ?? "Autre"),
    categorie: s(r.categorie_tournoi),
    ville: s(r.ville),
    paysCode: s(r.pays_code),
    paysNom: s(r.pays_nom),
    lat: num(r.lat),
    lng: num(r.lng),
    debut: r.date_debut as string,
    fin: r.date_fin as string,
  };
}

const SELECT_DEPL =
  "id, tournoi_id, joueur_id, coach_id, date_depart, date_retour_prevue, date_retour_confirmee, stade, dernier_resultat, annule, app_comp_tournois(*), joueurs(prenom, nom, photo_url, categorie_age), entraineurs(prenom, nom)";

function deplDe(r: Row, notes: Map<string, string>, enc: Map<string, CompEncadrant[]>): CompDepl | null {
  const t = r.app_comp_tournois as Row | null;
  if (!t) return null;
  const j = r.joueurs as Row | null;
  const e = r.entraineurs as Row | null;
  const nom = j ? v3NomComplet(String(j.prenom ?? ""), String(j.nom ?? "")) : "Joueur";
  return {
    id: r.id as string,
    tournoiId: r.tournoi_id as string,
    tournoi: tournoiDe(t),
    joueurId: r.joueur_id as string,
    joueurNom: nom,
    joueurPrenom: j ? String(j.prenom ?? "") : "",
    photoUrl: s(j?.photo_url),
    categorieJoueur: s(j?.categorie_age),
    coachId: s(r.coach_id),
    coachNom: (() => {
      const noms = (enc.get(r.id as string) ?? []).map((x) => x.nom);
      if (noms.length) return noms.join(", ");
      return e ? v3NomComplet(String(e.prenom ?? ""), String(e.nom ?? "")) : null;
    })(),
    encadrement: enc.get(r.id as string) ?? [],
    suivant: null,
    precedentNom: null,
    depart: r.date_depart as string,
    retourPrevu: r.date_retour_prevue as string,
    retourConfirme: s(r.date_retour_confirmee),
    stade: s(r.stade),
    resultat: s(r.dernier_resultat),
    annule: Boolean(r.annule),
    note: notes.get(r.id as string) ?? null,
  };
}

export async function loadCompetition(): Promise<CompLoad> {
  const today = compToday();
  const vide: CompLoad = { ready: false, error: null, today, tournois: [], deplacements: [], joueurs: [], coachs: [], droits: COMP_DROITS_VIDES };
  if (!isSupabaseConfigured()) return { ...vide, error: "Supabase non configuré." };
  const droits = await compDroits();
  if (!droits.voir) return { ...vide, droits, error: "Accès non autorisé." };
  try {
    const sb = await getSupabaseServerDataClient();
    const peutEditer = droits.ajouter || droits.modifier;
    const [deplR, tournoisR, notesR, joueursR, coachsR, encR] = await Promise.all([
      sb.from("app_comp_deplacements").select(SELECT_DEPL).order("date_depart", { ascending: false }),
      sb.from("app_comp_tournois").select("*").order("date_debut", { ascending: false }),
      droits.interneVoir ? sb.from("app_comp_notes").select("deplacement_id, texte") : Promise.resolve({ data: [] as Row[], error: null }),
      peutEditer ? sb.from("joueurs").select("id, prenom, nom, categorie_age").order("prenom") : Promise.resolve({ data: [] as Row[], error: null }),
      peutEditer ? sb.from("entraineurs").select("id, prenom, nom").order("prenom") : Promise.resolve({ data: [] as Row[], error: null }),
      sb.from("app_comp_encadrement").select("deplacement_id, entraineur_id, nom_libre, role, entraineurs(prenom, nom)"),
    ]);
    if (deplR.error) {
      v3LogError("app_comp_deplacements", deplR.error.message);
      const absente = /app_comp_/.test(deplR.error.message);
      return { ...vide, droits, error: absente ? "Tables En compétition absentes (migration 082)." : "Impossible de charger les déplacements." };
    }
    const notes = new Map<string, string>();
    for (const n of (notesR.data ?? []) as Row[]) if (n.texte) notes.set(n.deplacement_id as string, String(n.texte));
    const enc = new Map<string, CompEncadrant[]>();
    // Table absente (migration 083 non appliquée) : on continue sans encadrement détaillé.
    for (const x of ((encR.error ? [] : encR.data ?? []) as unknown as Row[])) {
      const e = x.entraineurs as Row | null;
      const nom = e ? v3NomComplet(String(e.prenom ?? ""), String(e.nom ?? "")) : String(x.nom_libre ?? "").trim();
      if (!nom) continue;
      const k = x.deplacement_id as string;
      enc.set(k, [...(enc.get(k) ?? []), { entraineurId: s(x.entraineur_id), nom, role: String(x.role ?? "Coach") }]);
    }
    const deplacements = ((deplR.data ?? []) as unknown as Row[]).map((r) => deplDe(r, notes, enc)).filter((d): d is CompDepl => d !== null);
    const deplacementsChaines = compEnchainer(deplacements);
    return {
      ready: true,
      error: null,
      today,
      droits,
      tournois: ((tournoisR.data ?? []) as Row[]).map(tournoiDe),
      deplacements: deplacementsChaines,
      joueurs: ((joueursR.data ?? []) as Row[]).map((r) => ({ id: r.id as string, nom: v3NomComplet(String(r.prenom ?? ""), String(r.nom ?? "")), categorie: s(r.categorie_age) })),
      coachs: ((coachsR.data ?? []) as Row[]).map((r) => ({ id: r.id as string, nom: v3NomComplet(String(r.prenom ?? ""), String(r.nom ?? "")) })),
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    v3LogError("loadCompetition", msg);
    return { ...vide, droits, error: msg };
  }
}

/**
 * Absences en compétition pour l'Effectif : lecture seule, sans exiger la rubrique « En compétition »
 * (la base autorise la lecture des déplacements aux comptes qui voient l'Effectif).
 */
export async function loadAbsencesEffectif(): Promise<CompAbsenceEffectif[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const sb = await getSupabaseServerDataClient();
    const today = compToday();
    const depuis = new Date();
    depuis.setDate(depuis.getDate() - 120);
    const { data, error } = await sb
      .from("app_comp_deplacements")
      .select(SELECT_DEPL)
      .eq("annule", false)
      .gte("date_retour_prevue", depuis.toISOString().slice(0, 10));
    if (error) {
      // Table absente (migration non appliquée) : l'Effectif continue de fonctionner sans absences.
      return [];
    }
    const res: CompAbsenceEffectif[] = [];
    const brut = ((data ?? []) as unknown as Row[]).map((r) => deplDe(r, new Map(), new Map())).filter((x): x is CompDepl => x !== null);
    for (const d of compEnchainer(brut)) {
      const abs = compAbsence(d, today);
      if (!abs) continue;
      res.push({
        deplacementId: d.id,
        joueurId: d.joueurId,
        joueurNom: d.joueurNom,
        debut: abs.debut,
        fin: abs.fin,
        retourPrevu: d.retourPrevu,
        retourConfirme: d.retourConfirme,
        destination: compDestination(d.tournoi),
        motif: d.tournoi.categorie ? `${d.tournoi.circuit} ${d.tournoi.categorie}` : `Tournoi ${d.tournoi.circuit}`,
        statut: compStatut(d, today),
        photoUrl: d.photoUrl,
        categorie: d.categorieJoueur,
      });
    }
    return res;
  } catch (e) {
    v3LogError("loadAbsencesEffectif", e instanceof Error ? e.message : String(e));
    return [];
  }
}
