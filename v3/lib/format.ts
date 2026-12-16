import { timeToMinutes } from "./creneau";

const JOURS_FR = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const JOURS_COURT = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
const MOIS_COURT = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

function parseIsoDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
}

function titleCaseWord(raw: string): string {
  const s = raw.trim();
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

/** Prénom en casse professionnelle : « jean-pierre » → « Jean-Pierre », « EL MEHDI » → « El Mehdi ». */
export function v3Prenom(prenom: string | null | undefined): string {
  return String(prenom ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/(^|[\s'’-])(\p{L})/gu, (_m, sep: string, c: string) => sep + c.toUpperCase());
}

/** Nom de famille en majuscules : « el aouni » → « EL AOUNI ». */
export function v3NomFamille(nom: string | null | undefined): string {
  return String(nom ?? "").trim().replace(/\s+/g, " ").toUpperCase();
}

/** Format officiel de l'application : « Prénom NOM », toujours complet. */
export function v3NomComplet(prenom: string | null | undefined, nom: string | null | undefined): string {
  return `${v3Prenom(prenom)} ${v3NomFamille(nom)}`.trim() || "—";
}

/** Conservé pour compatibilité : affiche désormais le nom complet (plus d'abréviation). */
export function v3NomCourt(prenom: string, nom: string): string {
  return v3NomComplet(prenom, nom);
}

/**
 * Nom saisi en une seule zone (nom libre) : mots déjà en majuscules = nom de famille,
 * sinon premier mot = prénom et le reste = NOM.
 */
export function v3NomLibre(complet: string | null | undefined): string {
  const mots = String(complet ?? "").trim().split(/\s+/).filter(Boolean);
  if (!mots.length) return "";
  const estMaj = (m: string) => m === m.toUpperCase() && m !== m.toLowerCase();
  const mixte = mots.some(estMaj) && mots.some((m) => !estMaj(m));
  if (mixte) {
    const prenoms = mots.filter((m) => !estMaj(m));
    const noms = mots.filter(estMaj);
    return v3NomComplet(prenoms.join(" "), noms.join(" "));
  }
  return v3NomComplet(mots[0]!, mots.slice(1).join(" "));
}

export function v3HeureInput(raw: string): string {
  return raw.slice(0, 5);
}

/** 09:15 → 9h15 ; 09:00 → 9h */
export function v3HeureAffiche(raw: string): string {
  const [hRaw, mRaw] = v3HeureInput(raw).split(":");
  const h = Number(hRaw);
  const m = mRaw ?? "00";
  if (!Number.isFinite(h)) return raw;
  return m === "00" ? `${h}h` : `${h}h${m}`;
}

export function v3MinutesToHeure(total: number): string {
  const safe = Math.max(0, Math.min(24 * 60, Math.round(total)));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function v3FinDepuisDuree(heureDebut: string, dureeMinutes: number): string {
  return v3MinutesToHeure(timeToMinutes(heureDebut) + Math.max(0, dureeMinutes));
}

export function v3DureeMinutes(heureDebut: string, heureFin: string): number | null {
  const debut = timeToMinutes(heureDebut);
  const fin = timeToMinutes(heureFin);
  if (!Number.isFinite(debut) || !Number.isFinite(fin) || fin <= debut) return null;
  return fin - debut;
}

/** « 9h15 – 11h30 » */
export function v3CreneauAffiche(heureDebut: string, dureeMinutes: number, sep = " – "): string {
  return `${v3HeureAffiche(heureDebut)}${sep}${v3HeureAffiche(v3FinDepuisDuree(heureDebut, dureeMinutes))}`;
}

export function v3TodayISO(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function v3FormatJourLong(isoDate: string): string {
  const date = parseIsoDate(isoDate);
  const nom = JOURS_FR[date.getDay()] ?? "";
  return `${nom.charAt(0).toUpperCase()}${nom.slice(1)} ${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** « Lun 14 » */
export function v3JourChip(isoDate: string): string {
  const date = parseIsoDate(isoDate);
  return `${JOURS_COURT[date.getDay()] ?? ""} ${date.getDate()}`;
}

/** « Semaine 14–20 déc. » ou « Semaine 28 déc. – 3 janv. » */
export function v3SemaineBandeau(isoDate: string): string {
  const days = v3WeekDates(isoDate);
  const a = parseIsoDate(days[0]!);
  const b = parseIsoDate(days[6]!);
  const moisA = MOIS_COURT[a.getMonth()] ?? "";
  const moisB = MOIS_COURT[b.getMonth()] ?? "";
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) {
    return `Semaine ${a.getDate()}–${b.getDate()} ${moisA}`;
  }
  return `Semaine ${a.getDate()} ${moisA} – ${b.getDate()} ${moisB}`;
}

/** Heure ronde suivante (10:00 pile reste 10:00). */
export function v3ProchaineHeureRonde(now = new Date()): string {
  const d = new Date(now);
  if (d.getMinutes() > 0 || d.getSeconds() > 0 || d.getMilliseconds() > 0) {
    d.setHours(d.getHours() + 1, 0, 0, 0);
  }
  const h = Math.min(20, Math.max(7, d.getHours()));
  return `${String(h).padStart(2, "0")}:00`;
}

export function v3ShiftWeek(isoDate: string, deltaWeeks: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(y!, (m ?? 1) - 1, (d ?? 1) + deltaWeeks * 7);
  return v3TodayISO(date);
}

export function v3WeekTitle(isoDate: string): string {
  const days = v3WeekDates(isoDate);
  const a = days[0]!;
  const b = days[6]!;
  const [, am, ad] = a.split("-");
  const [, bm, bd] = b.split("-");
  return `Plan ${ad}/${am} – ${bd}/${bm}`;
}

export function v3WeekDates(isoDate: string): string[] {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(y!, (m ?? 1) - 1, d ?? 1);
  const day = date.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  const monday = new Date(date);
  monday.setDate(date.getDate() + mondayOffset);
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(monday);
    x.setDate(monday.getDate() + i);
    return v3TodayISO(x);
  });
}

export const V3_HEURES = [
  "07:00",
  "08:00",
  "09:00",
  "10:00",
  "11:00",
  "12:00",
  "13:00",
  "14:00",
  "15:00",
  "16:00",
  "17:00",
  "18:00",
  "19:00",
  "20:00",
] as const;
