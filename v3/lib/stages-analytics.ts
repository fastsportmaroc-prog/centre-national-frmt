/** Analyses du module Stages (pures). Trois notions d'heures distinctes :
 *  - heures de stage    : durée réelle d'activité (créneaux parallèles comptés une fois) ;
 *  - heures terrains    : durée × nombre de terrains mobilisés (somme des séances) ;
 *  - heures entraîneurs : durée des séances où l'entraîneur est affecté (par entraîneur). */
import type { V3Periode, V3Stage, V3StageJoueur, V3StaffRole } from "./stages-types";
import { v3JoursStage } from "./stages-types";

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Bornes de période avec décalage (‹ précédente / suivante ›). */
export function v3Bornes(p: V3Periode, today: string, offset: number, perso?: { du: string; au: string }) {
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  if (p === "semaine") {
    const t = new Date(y, m - 1, d + offset * 7);
    const lundi = new Date(t);
    lundi.setDate(t.getDate() - ((t.getDay() + 6) % 7));
    const dim = new Date(lundi);
    dim.setDate(lundi.getDate() + 6);
    return { du: iso(lundi), au: iso(dim) };
  }
  const span = p === "mois" ? 1 : p === "trimestre" ? 3 : p === "semestre" ? 6 : p === "annee" ? 12 : 0;
  if (span) {
    const base = p === "mois" ? m - 1 : Math.floor((m - 1) / span) * span;
    return { du: iso(new Date(y, base + offset * span, 1)), au: iso(new Date(y, base + offset * span + span, 0)) };
  }
  if (p === "perso" && perso?.du && perso?.au) return perso;
  return { du: "2000-01-01", au: "2100-12-31" };
}

export function v3LibellePeriode(p: V3Periode, b: { du: string; au: string }): string {
  if (p === "lancement") return "Depuis le lancement";
  const f = (x: string, o: Intl.DateTimeFormatOptions) => new Date(`${x}T12:00:00Z`).toLocaleDateString("fr-FR", { ...o, timeZone: "UTC" });
  if (p === "mois") return f(b.du, { month: "long", year: "numeric" });
  if (p === "annee") return b.du.slice(0, 4);
  return `${f(b.du, { day: "numeric", month: "short" })} – ${f(b.au, { day: "numeric", month: "short", year: "numeric" })}`;
}

/** Minutes d'activité réelles d'un stage (union des créneaux par jour). */
export function v3MinutesStage(s: V3Stage): number {
  const parJour = new Map<string, [number, number][]>();
  for (const x of s.seancesDetail) parJour.set(x.date, [...(parJour.get(x.date) ?? []), [x.debut, x.debut + x.duree]]);
  let total = 0;
  for (const list of parJour.values()) {
    list.sort((a, b) => a[0] - b[0]);
    let [cs, ce] = list[0]!;
    for (const [a, b] of list.slice(1)) {
      if (a <= ce) ce = Math.max(ce, b);
      else { total += ce - cs; cs = a; ce = b; }
    }
    total += ce - cs;
  }
  return total;
}

/** Minutes d'intervention d'un entraîneur sur un stage (séances affectées, créneaux parallèles comptés une fois). */
export function v3MinutesCoach(s: V3Stage, coachId: string): number | null {
  const sea = s.seancesDetail.filter((x) => x.coachs.includes(coachId));
  if (!sea.length) return null;
  return v3MinutesStage({ ...s, seancesDetail: sea });
}

export const h = (min: number) => Math.round((min / 60) * 10) / 10;

export function v3CleClub(club: string | null | undefined): string | null {
  const c = (club ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return c || null;
}

export type V3Agregat = {
  stages: V3Stage[];
  realises: number;
  jours: number;
  minutesStage: number;
  minutesTerrains: number;
  participations: number;
  nonNominatives: number;
  presences: number;
  joueurs: Set<string>;
  clubs: Set<string>;
  staff: Set<string>;
};

export function v3Agreger(stages: V3Stage[], joueurs: Map<string, V3StageJoueur>): V3Agregat {
  const a: V3Agregat = { stages, realises: 0, jours: 0, minutesStage: 0, minutesTerrains: 0, participations: 0, nonNominatives: 0, presences: 0, joueurs: new Set(), clubs: new Set(), staff: new Set() };
  for (const s of stages) {
    if (s.statut === "annule" || s.statut === "reporte") continue;
    if (s.statut === "realise") a.realises++;
    a.jours += v3JoursStage(s);
    a.minutesStage += v3MinutesStage(s);
    a.minutesTerrains += s.minutesTerrains;
    a.participations += s.participants.length;
    if (!s.participants.length && s.effectifAnnonce) a.nonNominatives += s.effectifAnnonce;
    for (const p of s.participants) {
      a.joueurs.add(p.joueurId);
      if (p.statut === "present") a.presences++;
      const k = v3CleClub(joueurs.get(p.joueurId)?.club);
      if (k) a.clubs.add(k);
    }
    for (const st of s.staff) a.staff.add(st.entraineurId ?? st.nom.toLowerCase());
  }
  return a;
}

/* ------------------------------ Clubs ------------------------------ */
export type V3ClubStat = {
  cle: string;
  nom: string;
  joueurs: Map<string, number>;
  participations: number;
  stages: Set<string>;
  presences: number;
  categories: Map<string, number>;
  garcons: number;
  filles: number;
  dernier: string;
  parMois: Map<string, number>;
};

export function v3StatsClubs(stages: V3Stage[], joueurs: Map<string, V3StageJoueur>, categorie = ""): { clubs: V3ClubStat[]; sansClub: number } {
  const map = new Map<string, V3ClubStat>();
  const noms = new Map<string, Map<string, number>>();
  const sans = new Set<string>();
  for (const s of stages) {
    if (s.statut === "annule" || s.statut === "reporte" || (categorie && s.categorie !== categorie)) continue;
    for (const p of s.participants) {
      const j = joueurs.get(p.joueurId);
      const cle = v3CleClub(j?.club);
      if (!j || !cle) { sans.add(p.joueurId); continue; }
      const c: V3ClubStat = map.get(cle) ?? { cle, nom: "", joueurs: new Map(), participations: 0, stages: new Set(), presences: 0, categories: new Map(), garcons: 0, filles: 0, dernier: s.dateDebut, parMois: new Map() };
      const vu = c.joueurs.has(j.id);
      c.joueurs.set(j.id, (c.joueurs.get(j.id) ?? 0) + 1);
      c.participations++;
      c.stages.add(s.id);
      if (p.statut === "present") c.presences++;
      if (!vu) {
        const cat = j.categorie ?? s.categorie ?? "?";
        c.categories.set(cat, (c.categories.get(cat) ?? 0) + 1);
        if ((j.sexe ?? "").toUpperCase().startsWith("F")) c.filles++; else if (j.sexe) c.garcons++;
      }
      if (s.dateDebut > c.dernier) c.dernier = s.dateDebut;
      const mois = s.dateDebut.slice(0, 7);
      c.parMois.set(mois, (c.parMois.get(mois) ?? 0) + 1);
      const n = noms.get(cle) ?? new Map();
      n.set(j.club!.trim(), (n.get(j.club!.trim()) ?? 0) + 1);
      noms.set(cle, n);
      map.set(cle, c);
    }
  }
  for (const c of map.values()) c.nom = [...(noms.get(c.cle) ?? new Map()).entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? c.cle;
  return { clubs: [...map.values()], sansClub: sans.size };
}

/* ---------------------------- Entraîneurs ---------------------------- */
export type V3CoachStat = {
  cle: string;
  nom: string;
  roles: Set<V3StaffRole>;
  stages: V3Stage[];
  jours: number;
  minutes: number | null;
  categories: Set<string>;
  joueurs: Set<string>;
  participations: number;
  dernier: string;
  parMois: Map<string, number>;
};

export function v3StatsCoachs(stages: V3Stage[], coachs: Map<string, string>): V3CoachStat[] {
  const map = new Map<string, V3CoachStat>();
  for (const s of stages) {
    if (s.statut === "annule" || s.statut === "reporte") continue;
    const ids = new Map<string, { nom: string; roles: Set<V3StaffRole>; id: string | null }>();
    for (const st of s.staff) {
      const k = st.entraineurId ?? `libre:${st.nom.toLowerCase()}`;
      const e = ids.get(k) ?? { nom: st.nom, roles: new Set(), id: st.entraineurId };
      e.roles.add(st.role);
      ids.set(k, e);
    }
    for (const x of s.seancesDetail) for (const c of x.coachs)
      if (!ids.has(c)) ids.set(c, { nom: coachs.get(c) ?? "Entraîneur", roles: new Set(["entraineur"]), id: c });
    for (const [k, e] of ids) {
      const c: V3CoachStat = map.get(k) ?? { cle: k, nom: e.nom, roles: new Set(), stages: [], jours: 0, minutes: null, categories: new Set(), joueurs: new Set(), participations: 0, dernier: s.dateDebut, parMois: new Map() };
      e.roles.forEach((r) => c.roles.add(r));
      c.stages.push(s);
      // Journées d'intervention : jours où il a une séance affectée, sinon durée du stage (staff déclaré).
      const joursAffectes = e.id ? new Set(s.seancesDetail.filter((x) => x.coachs.includes(e.id!)).map((x) => x.date)).size : 0;
      c.jours += joursAffectes || v3JoursStage(s);
      const m = e.id ? v3MinutesCoach(s, e.id) : null;
      if (m != null) c.minutes = (c.minutes ?? 0) + m;
      if (s.categorie) c.categories.add(s.categorie);
      s.participants.forEach((p) => c.joueurs.add(p.joueurId));
      c.participations += s.participants.length;
      if (s.dateDebut > c.dernier) c.dernier = s.dateDebut;
      const mois = s.dateDebut.slice(0, 7);
      c.parMois.set(mois, (c.parMois.get(mois) ?? 0) + 1);
      map.set(k, c);
    }
  }
  return [...map.values()];
}

/* ---------------------------- Catégories ---------------------------- */
export type V3CatStat = { cat: string; agg: V3Agregat; coachs: Set<string>; parMois: Map<string, number> };

export function v3StatsCategories(stages: V3Stage[], joueurs: Map<string, V3StageJoueur>): V3CatStat[] {
  const cats = new Map<string, V3Stage[]>();
  for (const s of stages) {
    if (s.statut === "annule" || s.statut === "reporte") continue;
    const k = s.categorie ?? "Autre";
    cats.set(k, [...(cats.get(k) ?? []), s]);
  }
  return [...cats.entries()].map(([cat, list]) => {
    const coachs = new Set<string>();
    const parMois = new Map<string, number>();
    for (const s of list) {
      s.staff.forEach((x) => coachs.add(x.entraineurId ?? x.nom));
      s.seancesDetail.forEach((x) => x.coachs.forEach((c) => coachs.add(c)));
      parMois.set(s.dateDebut.slice(0, 7), (parMois.get(s.dateDebut.slice(0, 7)) ?? 0) + 1);
    }
    return { cat, agg: v3Agreger(list, joueurs), coachs, parMois };
  });
}

export function v3Mois(stages: V3Stage[]): string[] {
  const ms = [...new Set(stages.map((s) => s.dateDebut.slice(0, 7)))].sort();
  if (!ms.length) return [];
  const out: string[] = [];
  let [y, m] = ms[0]!.split("-").map(Number) as [number, number];
  const fin = ms[ms.length - 1]!;
  while (out.length < 36) {
    const k = `${y}-${String(m).padStart(2, "0")}`;
    out.push(k);
    if (k >= fin) break;
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}

export const v3MoisCourt = (k: string) =>
  new Date(`${k}-15T12:00:00Z`).toLocaleDateString("fr-FR", { month: "short", timeZone: "UTC" }).replace(".", "");
