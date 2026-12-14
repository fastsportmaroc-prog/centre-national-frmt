/** Présence au Centre — types et calculs partagés. */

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
};

export type V3PresenceLoad = {
  ready: boolean;
  error: string | null;
  presences: V3Presence[];
  joueursOptions: { id: string; nom: string }[];
  staffOptions: { id: string; nom: string; fonction: string | null }[];
};

export type V3PresenceEtat = "present" | "arrive" | "parti" | "hors";

export function v3PresenceEtat(p: V3Presence, jour: string): V3PresenceEtat {
  if (p.dateArrivee > jour) return "arrive";
  if (p.dateDepart && p.dateDepart < jour) return "parti";
  return "present";
}

export function v3PresentLe(p: V3Presence, jour: string): boolean {
  return p.dateArrivee <= jour && (!p.dateDepart || p.dateDepart >= jour);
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
