/** « En compétition » — types et calculs partagés (serveur, client, Effectif). */

export type CompStatut =
  | "depart_programme"
  | "en_deplacement"
  | "en_competition"
  | "competition_terminee"
  | "retour_prevu"
  | "enchaine"
  | "de_retour"
  | "annule";

export const COMP_STATUT_LABELS: Record<CompStatut, string> = {
  depart_programme: "Départ programmé",
  en_deplacement: "En déplacement",
  en_competition: "En compétition",
  competition_terminee: "Compétition terminée",
  retour_prevu: "Retour prévu",
  enchaine: "Tournoi suivant enchaîné",
  de_retour: "De retour au CNE",
  annule: "Annulé",
};

export const COMP_STATUT_COULEURS: Record<CompStatut, { bg: string; fg: string }> = {
  depart_programme: { bg: "#eef2ff", fg: "#3730a3" },
  en_deplacement: { bg: "#fef3c7", fg: "#92400e" },
  en_competition: { bg: "#e8f5ee", fg: "#006233" },
  competition_terminee: { bg: "#f1f5f9", fg: "#475569" },
  retour_prevu: { bg: "#e0f2fe", fg: "#0369a1" },
  enchaine: { bg: "#f3e8ff", fg: "#6b21a8" },
  de_retour: { bg: "#f1f5f9", fg: "#64748b" },
  annule: { bg: "#fde8e8", fg: "#c1272d" },
};

export const COMP_CIRCUITS = ["ITF", "ATP", "WTA", "Tennis Europe", "Tennis Africa", "National", "Autre"] as const;
export const COMP_CATEGORIES_TOURNOI = [
  "M15", "M25", "W15", "W35", "W50", "W75", "Challenger", "J30", "J60", "J100", "J200", "J300", "J500", "J1", "J2", "J3", "U12", "U14", "U16", "Grade 1", "Grade 2", "Grade A", "Autre",
] as const;

export type CompTournoi = {
  id: string;
  nom: string;
  circuit: string;
  categorie: string | null;
  ville: string | null;
  paysCode: string | null;
  paysNom: string | null;
  lat: number | null;
  lng: number | null;
  debut: string;
  fin: string;
};

export const COMP_ROLES_ENCADREMENT = ["Coach", "Préparateur physique", "Kiné", "Responsable", "Accompagnateur", "Autre"] as const;

export type CompEncadrant = { entraineurId: string | null; nom: string; role: string };

export type CompDepl = {
  id: string;
  tournoiId: string;
  tournoi: CompTournoi;
  joueurId: string;
  joueurNom: string;
  joueurPrenom: string;
  photoUrl: string | null;
  categorieJoueur: string | null;
  coachId: string | null;
  coachNom: string | null;
  /** Toutes les personnes d'encadrement (coachs, staff, autres). */
  encadrement: CompEncadrant[];
  /** Tournoi suivant du même joueur sans retour au Centre entre les deux (calculé). */
  suivant: { depart: string; nom: string } | null;
  /** Tournoi précédent enchaîné (calculé). */
  precedentNom: string | null;
  depart: string;
  retourPrevu: string;
  retourConfirme: string | null;
  stade: string | null;
  resultat: string | null;
  annule: boolean;
  /** Observation interne : uniquement si le compte y est autorisé. */
  note: string | null;
};

export type CompDroits = { voir: boolean; ajouter: boolean; modifier: boolean; supprimer: boolean; interneVoir: boolean; interneModifier: boolean };

export type CompOption = { id: string; nom: string; categorie?: string | null };

export type CompLoad = {
  ready: boolean;
  error: string | null;
  today: string;
  tournois: CompTournoi[];
  deplacements: CompDepl[];
  joueurs: CompOption[];
  coachs: CompOption[];
  droits: CompDroits;
};

export const COMP_DROITS_VIDES: CompDroits = { voir: false, ajouter: false, modifier: false, supprimer: false, interneVoir: false, interneModifier: false };

/* ------------------------------------------------------------------ dates */
export function compAjouterJours(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function compJoursEntre(a: string, b: string): number {
  return Math.round((new Date(`${b}T12:00:00Z`).getTime() - new Date(`${a}T12:00:00Z`).getTime()) / 86400000);
}
const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
export function compDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [, m, d] = iso.split("-");
  return `${Number(d)} ${MOIS[Number(m) - 1] ?? ""}`;
}
export function compDateLongue(iso: string | null | undefined): string {
  if (!iso) return "—";
  return `${compDate(iso)} ${iso.slice(0, 4)}`;
}
export function compPeriode(a: string, b: string): string {
  if (a === b) return compDate(a);
  return `${compDate(a)} → ${compDate(b)}`;
}

/* ----------------------------------------------------------------- statuts */
/**
 * Statut calculé (rien n'est stocké). Un joueur n'est « de retour » que si la logistique l'a confirmé :
 * une compétition terminée ne le remet jamais automatiquement au Centre.
 */
/**
 * Un joueur peut rester deux semaines (ou plus) en compétition en enchaînant plusieurs tournois :
 * la fin d'un tournoi n'est PAS un retour au Centre. Deux déplacements d'un même joueur sont enchaînés
 * quand les tournois ne se chevauchent pas et que le suivant part avant le retour prévu du précédent
 * (ou au plus 3 jours après la fin du précédent), sans retour confirmé entre les deux.
 * Seul le dernier maillon de la chaîne porte le retour au Centre.
 */
export function compEnchainer(liste: CompDepl[]): CompDepl[] {
  const par = new Map<string, CompDepl[]>();
  for (const d of liste) {
    if (d.annule) continue;
    par.set(d.joueurId, [...(par.get(d.joueurId) ?? []), d]);
  }
  const suivant = new Map<string, CompDepl>();
  for (const items of par.values()) {
    const tri = [...items].sort((a, b) => a.depart.localeCompare(b.depart) || a.tournoi.debut.localeCompare(b.tournoi.debut));
    for (let i = 0; i < tri.length - 1; i++) {
      const cur = tri[i];
      const nxt = tri[i + 1];
      const sansChevauchement = nxt.tournoi.debut > cur.tournoi.fin;
      const proche = nxt.depart <= cur.retourPrevu || nxt.depart <= compAjouterJours(cur.tournoi.fin, 3);
      const pasRevenu = !cur.retourConfirme || nxt.depart <= cur.retourConfirme;
      if (sansChevauchement && proche && pasRevenu) suivant.set(cur.id, nxt);
    }
  }
  const precedent = new Map<string, CompDepl>();
  for (const [id, nxt] of suivant) {
    const cur = liste.find((x) => x.id === id);
    if (cur) precedent.set(nxt.id, cur);
  }
  return liste.map((d) => {
    const n = suivant.get(d.id);
    const p = precedent.get(d.id);
    return { ...d, suivant: n ? { depart: n.depart, nom: n.tournoi.nom } : null, precedentNom: p ? p.tournoi.nom : null };
  });
}

export function compStatut(d: CompDepl, today: string): CompStatut {
  if (d.annule) return "annule";
  if (d.suivant && today >= d.suivant.depart && today > d.tournoi.fin) return "enchaine";
  if (d.retourConfirme && d.retourConfirme <= today) return "de_retour";
  if (today < d.depart) return "depart_programme";
  if (today < d.tournoi.debut) return "en_deplacement";
  if (today <= d.tournoi.fin) return "en_competition";
  // compétition terminée, retour non confirmé (jamais « retour prévu » si un autre tournoi suit)
  if (d.suivant) return "competition_terminee";
  if (d.retourPrevu <= compAjouterJours(today, 1)) return "retour_prevu";
  return "competition_terminee";
}

/** Parti et non revenu : concerne la rubrique « En cours ». */
export function compEstEnCours(s: CompStatut): boolean {
  return s === "en_deplacement" || s === "en_competition" || s === "competition_terminee" || s === "retour_prevu";
}

export function compEstInternational(t: CompTournoi): boolean {
  return Boolean(t.paysCode) && t.paysCode !== "MA";
}

/** Retour prévu dépassé sans confirmation de la logistique : à relancer. */
export function compRetourAConfirmer(d: CompDepl, today: string): boolean {
  return !d.annule && !d.suivant && !d.retourConfirme && d.retourPrevu < today && today > d.tournoi.fin;
}

/**
 * Période d'absence au Centre (pour l'Effectif) : du départ au veille du retour.
 * Sans confirmation, une fois le retour prévu dépassé, l'absence reste ouverte (fin = null).
 */
export function compAbsence(d: CompDepl, today: string): { debut: string; fin: string | null } | null {
  if (d.annule) return null;
  // Enchaîné : absence continue jusqu'au départ du tournoi suivant (pas de retour au Centre entre les deux)
  if (d.suivant && !d.retourConfirme) {
    const fin = compAjouterJours(d.suivant.depart, -1);
    return fin < d.depart ? null : { debut: d.depart, fin };
  }
  if (d.retourConfirme) {
    const fin = compAjouterJours(d.retourConfirme, -1);
    return fin < d.depart ? null : { debut: d.depart, fin };
  }
  if (d.retourPrevu > today) return { debut: d.depart, fin: compAjouterJours(d.retourPrevu, -1) };
  return { debut: d.depart, fin: null };
}

/* ------------------------------------------------------------------ affichage */
export function compDestination(t: CompTournoi): string {
  return [t.ville, t.paysNom].filter(Boolean).join(", ") || "—";
}
export function compFlagUrl(code: string | null | undefined): string | null {
  return code && /^[A-Za-z]{2}$/.test(code) ? `https://flagcdn.com/w40/${code.toLowerCase()}.png` : null;
}

/* ------------------------------------------------------------------ alertes */
export type CompAlerte = { niveau: "info" | "attention"; message: string };

/* ------------------------------------------------------------------ statistiques */
export type CompStatsJoueur = {
  joueurId: string;
  nom: string;
  competitions: number;
  jours: number;
  nationales: number;
  internationales: number;
  pays: number;
  semaines: number;
};

export function compStatsAnnee(deplacements: CompDepl[], annee: number): { joueurs: CompStatsJoueur[]; categories: { label: string; n: number }[]; total: { competitions: number; jours: number; pays: number; semaines: number } } {
  const debutAn = `${annee}-01-01`;
  const finAn = `${annee}-12-31`;
  const par = new Map<string, { nom: string; items: CompDepl[] }>();
  for (const d of deplacements) {
    if (d.annule || d.depart > finAn || d.tournoi.fin < debutAn) continue;
    const e = par.get(d.joueurId) ?? { nom: d.joueurNom, items: [] };
    e.items.push(d);
    par.set(d.joueurId, e);
  }
  const semaineDe = (iso: string) => {
    const d = new Date(`${iso}T12:00:00Z`);
    const j = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() - j + 1);
    return d.toISOString().slice(0, 10);
  };
  const cats = new Map<string, number>();
  const tousPays = new Set<string>();
  const toutesSem = new Set<string>();
  let totalJours = 0;
  const joueurs: CompStatsJoueur[] = [];
  for (const [joueurId, e] of par) {
    const pays = new Set<string>();
    const sem = new Set<string>();
    let jours = 0;
    let nat = 0;
    let intl = 0;
    for (const d of e.items) {
      const fin = d.retourConfirme ?? d.retourPrevu;
      const a = d.depart < debutAn ? debutAn : d.depart;
      const b = fin > finAn ? finAn : fin;
      jours += Math.max(0, compJoursEntre(a, b));
      if (compEstInternational(d.tournoi)) intl += 1;
      else nat += 1;
      if (d.tournoi.paysCode) pays.add(d.tournoi.paysCode);
      for (let x = semaineDe(d.tournoi.debut < debutAn ? debutAn : d.tournoi.debut); x <= (d.tournoi.fin > finAn ? finAn : d.tournoi.fin); x = compAjouterJours(x, 7)) sem.add(x);
      const c = d.tournoi.categorie || d.tournoi.circuit || "Autre";
      cats.set(c, (cats.get(c) ?? 0) + 1);
    }
    pays.forEach((p) => tousPays.add(p));
    sem.forEach((x) => toutesSem.add(`${joueurId}:${x}`));
    totalJours += jours;
    joueurs.push({ joueurId, nom: e.nom, competitions: e.items.length, jours, nationales: nat, internationales: intl, pays: pays.size, semaines: sem.size });
  }
  joueurs.sort((a, b) => b.competitions - a.competitions || b.jours - a.jours || a.nom.localeCompare(b.nom, "fr"));
  const categories = [...cats].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
  return {
    joueurs,
    categories,
    total: { competitions: joueurs.reduce((s, j) => s + j.competitions, 0), jours: totalJours, pays: tousPays.size, semaines: toutesSem.size },
  };
}

/* ------------------------------------------------------------------ Effectif */
/** Absence à afficher dans l'Effectif (sans structure ajoutée : juste des informations enrichies). */
export type CompAbsenceEffectif = {
  deplacementId: string;
  joueurId: string;
  joueurNom: string;
  debut: string;
  fin: string | null;
  retourPrevu: string;
  retourConfirme: string | null;
  destination: string;
  motif: string;
  statut: CompStatut;
  photoUrl: string | null;
  categorie: string | null;
};
