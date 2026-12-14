import { v3AxeEstKine } from "./lieux";
import type { V3SeanceView } from "./programme-types";

/** Génération du message WhatsApp du programme (journalier ou hebdomadaire). Aucune donnée inventée. */

const SEP = "━━━━━━━━━━━━━━━━━━";
const MIDI = 13 * 60;

export type V3WaOptions = {
  mode: "jour" | "semaine";
  jour: string;
  semaine: string[];
  seances: V3SeanceView[];
  /** Joueurs retenus (vide = tous). */
  joueurIds: string[];
  misAJour: boolean;
};

const dateUtc = (iso: string) => new Date(`${iso}T12:00:00Z`);

function jourLong(iso: string, annee = true): string {
  return dateUtc(iso)
    .toLocaleDateString("fr-FR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      ...(annee ? { year: "numeric" } : {}),
      timeZone: "UTC",
    })
    .toLocaleUpperCase("fr-FR");
}

function semaineLabel(days: string[]): string {
  const a = dateUtc(days[0]!);
  const b = dateUtc(days[days.length - 1]!);
  const mois = (d: Date) => d.toLocaleDateString("fr-FR", { month: "long", timeZone: "UTC" });
  const debut = a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()}` : `${a.getUTCDate()} ${mois(a)}`;
  return `Semaine du ${debut} au ${b.getUTCDate()} ${mois(b)}`;
}

const heure = (h: string) => `${h.slice(0, 2)}h${h.slice(3, 5)}`;
const minutes = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

function prenomAffiche(p: string): string {
  return p
    .trim()
    .toLowerCase()
    .replace(/(^|[\s-])(\p{L})/gu, (_m, sep: string, c: string) => sep + c.toUpperCase());
}

/** Prénom seul ; initiale du nom ajoutée si deux joueurs ont le même prénom. */
function nomsCourts(seances: V3SeanceView[]): Map<string, string> {
  const joueurs = new Map<string, { prenom: string; nom: string }>();
  for (const s of seances) for (const j of s.joueurs) joueurs.set(j.id, j);
  const parPrenom = new Map<string, string[]>();
  for (const [id, j] of joueurs) {
    const k = prenomAffiche(j.prenom).toLowerCase();
    parPrenom.set(k, [...(parPrenom.get(k) ?? []), id]);
  }
  const res = new Map<string, string>();
  for (const [id, j] of joueurs) {
    const p = prenomAffiche(j.prenom) || j.nom.trim();
    const homonymes = (parPrenom.get(p.toLowerCase()) ?? []).length > 1;
    res.set(id, homonymes && j.nom.trim() ? `${p} ${j.nom.trim().charAt(0).toUpperCase()}` : p);
  }
  return res;
}

function activite(s: V3SeanceView): string {
  const label = [s.axeNom, s.axe2Nom].filter(Boolean).join(" + ");
  const emojis = [s.axeEmoji, s.axe2Emoji].filter((e) => e && e !== "•").join("");
  return emojis ? `${label} ${emojis}` : label;
}

function details(s: V3SeanceView): string | null {
  const lieu =
    s.terrainNom && s.lieu && s.lieu !== s.terrainNom ? `${s.terrainNom} · ${s.lieu}` : s.terrainNom || s.lieu || "";
  const parts = [lieu ? `📍 ${lieu}` : null, s.coachNom ? `👤 Coach ${s.coachNom}` : null].filter(Boolean);
  return parts.length ? `   ${parts.join("  ")}` : null;
}

/** Blocs : séances ayant exactement les mêmes joueurs, regroupées, par ordre chronologique. */
function blocs(list: V3SeanceView[], noms: Map<string, string>): string[] {
  const groupes = new Map<string, { ids: string[]; seances: V3SeanceView[] }>();
  for (const s of [...list].sort((a, b) => minutes(a.heureDebut) - minutes(b.heureDebut))) {
    const ids = s.joueurs.map((j) => j.id).sort();
    const key = ids.join("|");
    const g = groupes.get(key) ?? { ids, seances: [] };
    g.seances.push(s);
    groupes.set(key, g);
  }
  const lignes: string[] = [];
  for (const g of groupes.values()) {
    if (lignes.length) lignes.push("");
    const nomsGroupe = g.ids.map((id) => noms.get(id) ?? "").filter(Boolean);
    if (nomsGroupe.length) lignes.push(`${nomsGroupe.length > 1 ? "👥" : "👤"} ${nomsGroupe.join(" / ")}`);
    for (const s of g.seances) {
      lignes.push(`• ${heure(s.heureDebut)} — ${activite(s)}`);
      const d = details(s);
      if (d) lignes.push(d);
    }
  }
  return lignes;
}

function sectionsJour(list: V3SeanceView[], noms: Map<string, string>): string[] {
  const kine = list.filter((s) => v3AxeEstKine(s.axeCle, s.axeNom));
  const autres = list.filter((s) => !kine.includes(s));
  const matin = autres.filter((s) => minutes(s.heureDebut) < MIDI);
  const aprem = autres.filter((s) => minutes(s.heureDebut) >= MIDI);
  const out: string[] = [];
  const section = (titre: string, items: V3SeanceView[]) => {
    if (!items.length) return;
    if (out.length) out.push("", SEP, "");
    out.push(titre, "", ...blocs(items, noms));
  };
  section("☀️ MATIN", matin);
  section("🌤️ APRÈS-MIDI", aprem);
  section("💆 SOINS & RÉCUPÉRATION", kine);
  return out;
}

export function v3MessageWhatsApp(o: V3WaOptions): string {
  const filtre = new Set(o.joueurIds);
  const jours = o.mode === "jour" ? [o.jour] : o.semaine;
  const seances = o.seances
    .filter((s) => !s.annulee && jours.includes(s.dateSeance))
    .map((s) => (filtre.size ? { ...s, joueurs: s.joueurs.filter((j) => filtre.has(j.id)) } : s))
    .filter((s) => !filtre.size || s.joueurs.length > 0);
  const noms = nomsCourts(seances);

  const tete = [
    "🇲🇦 FRMT | CENTRE NATIONAL DE TENNIS",
    SEP,
    o.mode === "jour" ? "📋 PROGRAMME JOURNALIER" : "📋 PROGRAMME HEBDOMADAIRE",
    ...(o.mode === "jour" ? [`📅 ${jourLong(o.jour)}`] : []),
    `🗓️ ${semaineLabel(o.semaine)}`,
    ...(o.misAJour ? ["⚠️ PROGRAMME MIS À JOUR"] : []),
    SEP,
  ];

  const corps: string[] = [];
  if (o.mode === "jour") {
    const s = sectionsJour(seances, noms);
    corps.push(...(s.length ? s : ["Aucune séance programmée."]));
  } else {
    for (const d of o.semaine) {
      const s = sectionsJour(
        seances.filter((x) => x.dateSeance === d),
        noms
      );
      if (!s.length) continue;
      if (corps.length) corps.push("", SEP, "");
      corps.push(`📅 ${jourLong(d, false)}`, "", ...s);
    }
    if (!corps.length) corps.push("Aucune séance programmée.");
  }

  return [...tete, "", ...corps, "", SEP].join("\n");
}

/** Vrai si une séance du périmètre a été modifiée après publication. */
export function v3ProgrammeModifie(seances: V3SeanceView[], jours: string[]): boolean {
  return seances.some((s) => jours.includes(s.dateSeance) && (s.modifiee || s.annulee));
}
