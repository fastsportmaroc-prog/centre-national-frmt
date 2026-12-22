/** Présence au Centre — types et calculs partagés. */

import type { CompAbsenceEffectif } from "./competition-types";

export type V3Presence = {
  id: string;
  type: "joueur" | "staff";
  personneKey: string;
  joueurId: string | null;
  entraineurId: string | null;
  nomLibre: string | null;
  nom: string;
  photoUrl: string | null;
  fonction: string | null;
  categorie: string | null;
  dateArrivee: string;
  dateDepart: string | null;
  note: string | null;
  /** Origine : « manuel » (saisie Effectif), « lettre » (lettre d'hébergement), « billet » (billet d'avion). */
  source?: string;
  /** Absences en compétition (déplacements) : ces jours-là, la personne n'est pas comptée présente. */
  absences?: { debut: string; fin: string | null; destination: string; motif: string; retourPrevu: string; confirme: boolean }[];
};

/**
 * Une personne = une ligne de présence par période continue : les périodes qui se chevauchent ou se suivent
 * (lettre d'hébergement, billet d'avion, saisie manuelle) sont fusionnées pour éviter tout double comptage.
 * La saisie manuelle est conservée comme référence (identifiant, fonction, note) lorsqu'elle existe.
 */
export function v3FusionnerPresences<T extends { id: string; personneKey: string; dateArrivee: string; dateDepart: string | null; source?: string }>(liste: T[]): T[] {
  const parPersonne = new Map<string, T[]>();
  for (const p of liste) parPersonne.set(p.personneKey, [...(parPersonne.get(p.personneKey) ?? []), p]);
  const lendemain = (iso: string) => {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  };
  const res: T[] = [];
  for (const periodes of parPersonne.values()) {
    const tri = [...periodes].sort((a, b) => a.dateArrivee.localeCompare(b.dateArrivee));
    let cur: T | null = null;
    for (const p of tri) {
      const c = cur as T | null;
      if (c !== null && (c.dateDepart === null || p.dateArrivee <= lendemain(c.dateDepart))) {
        const finC: string | null = c.dateDepart;
        const finP: string | null = p.dateDepart;
        const fin: string | null = finC === null || finP === null ? null : finP > finC ? finP : finC;
        const base: T = (c.source ?? "manuel") === "manuel" || (p.source ?? "manuel") !== "manuel" ? c : p;
        const derivee: string | undefined = [c.source, p.source].find((x) => Boolean(x) && x !== "manuel");
        cur = { ...base, dateArrivee: c.dateArrivee, dateDepart: fin, ...(derivee ? { source: derivee } : {}) };
      } else {
        if (c !== null) res.push(c);
        cur = { ...p };
      }
    }
    if (cur) res.push(cur);
  }
  return res.sort((a, b) => a.dateArrivee.localeCompare(b.dateArrivee));
}

export type V3PresenceLoad = {
  ready: boolean;
  error: string | null;
  presences: V3Presence[];
  joueursOptions: { id: string; nom: string }[];
  staffOptions: { id: string; nom: string; fonction: string | null }[];
  /** Joueurs en compétition (lecture des déplacements) : justifient les absences dans l'Effectif. */
  competitions?: CompAbsenceEffectif[];
};

export type V3PresenceEtat = "present" | "arrive" | "parti" | "hors";

export function v3PresenceEtat(p: V3Presence, jour: string): V3PresenceEtat {
  if (p.dateArrivee > jour) return "arrive";
  if (p.dateDepart && p.dateDepart < jour) return "parti";
  return "present";
}

export function v3AbsentLe(p: V3Presence, jour: string): { destination: string; motif: string; retourPrevu: string; confirme: boolean } | null {
  for (const a of p.absences ?? []) if (a.debut <= jour && (a.fin === null || a.fin >= jour)) return a;
  return null;
}

export function v3PresentLe(p: V3Presence, jour: string): boolean {
  return p.dateArrivee <= jour && (!p.dateDepart || p.dateDepart >= jour) && !v3AbsentLe(p, jour);
}

export function v3JoursEntre(a: string, b: string): number {
  return Math.round((new Date(`${b}T12:00:00`).getTime() - new Date(`${a}T12:00:00`).getTime()) / 86400000);
}

const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

export function v3DateCourte(iso: string | null): string {
  if (!iso) return "—";
  const [, m, d] = iso.split("-");
  return `${Number(d)} ${MOIS[Number(m) - 1] ?? ""}`;
}

export function v3Periode(p: V3Presence): string {
  if (!p.dateDepart) return `depuis le ${v3DateCourte(p.dateArrivee)}`;
  return `${v3DateCourte(p.dateArrivee)} → ${v3DateCourte(p.dateDepart)}`;
}
