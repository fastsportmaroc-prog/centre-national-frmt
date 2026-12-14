/** Module « Stages nationaux » — types et calculs (purs, partagés client/serveur). */

export type V3StageStatut = "programme" | "realise" | "annule" | "reporte";
export type V3StageSexe = "garcons" | "filles" | "mixte";
export type V3StageType =
  | "detection" | "perfectionnement" | "regroupement" | "preparation_internationale"
  | "preparation_physique" | "tests" | "selection" | "formation" | "autre";
export type V3PartStatut = "convoque" | "confirme" | "present" | "absent";
export type V3StaffRole = "entraineur" | "preparateur_physique" | "kine" | "administratif";

export const V3_STAGE_CATEGORIES = ["U8", "U9", "U10", "U11", "U12", "U14", "U16", "U18", "Seniors", "Autre"] as const;
export const V3_STAGE_TYPES: Record<V3StageType, string> = {
  detection: "Stage national de détection",
  perfectionnement: "Stage de perfectionnement",
  regroupement: "Regroupement national",
  preparation_internationale: "Préparation compétition internationale",
  preparation_physique: "Préparation physique",
  tests: "Tests et évaluations",
  selection: "Sélection nationale",
  formation: "Stage de formation",
  autre: "Autre",
};
export const V3_STAGE_STATUTS: Record<V3StageStatut, string> = {
  programme: "Programmé",
  realise: "Réalisé",
  annule: "Annulé",
  reporte: "Reporté",
};
export const V3_STAGE_SEXES: Record<V3StageSexe, string> = { garcons: "Garçons", filles: "Filles", mixte: "Mixte" };
export const V3_PART_STATUTS: Record<V3PartStatut, string> = {
  convoque: "Convoqué",
  confirme: "Confirmé",
  present: "Présent",
  absent: "Absent",
};
export const V3_STAFF_ROLES: Record<V3StaffRole, string> = {
  entraineur: "Entraîneur",
  preparateur_physique: "Préparateur physique",
  kine: "Kinésithérapeute",
  administratif: "Encadrement administratif",
};

export type V3StageJoueur = {
  id: string;
  prenom: string;
  nom: string;
  club: string | null;
  categorie: string | null;
  sexe: string | null;
  naissance: string | null;
  permanent: boolean;
};

export type V3StageParticipant = {
  joueurId: string;
  statut: V3PartStatut;
  observations: string | null;
};

export type V3StageStaff = {
  entraineurId: string | null;
  nom: string;
  role: V3StaffRole;
};

export type V3StageSeance = { date: string; debut: number; duree: number; terrain: boolean; coachs: string[] };

export type V3Stage = {
  id: string;
  intitule: string;
  categorie: string | null;
  sexe: V3StageSexe;
  type: V3StageType;
  dateDebut: string;
  dateFin: string;
  lieu: string | null;
  objectif: string | null;
  responsableId: string | null;
  responsableNom: string | null;
  statut: V3StageStatut;
  effectifAnnonce: number | null;
  hebergement: string | null;
  restauration: string | null;
  transport: string | null;
  materiel: string | null;
  autresBesoins: string | null;
  source: string | null;
  estime: boolean;
  notes: string | null;
  participants: V3StageParticipant[];
  staff: V3StageStaff[];
  /** Agrégats issus des modules existants (pas de double saisie). */
  seances: number;
  seancesDetail: V3StageSeance[];
  minutesTerrains: number;
  sejours: number;
  hebergesPersonnes: number;
  chambres: number;
  nuitees: number;
  coutHebergement: number | null;
};

export type V3StagesLoad = {
  ready: boolean;
  error: string | null;
  stages: V3Stage[];
  joueurs: V3StageJoueur[];
  coachs: { id: string; nom: string }[];
};

/* --------------------------- Périodes --------------------------- */

export type V3Periode = "semaine" | "mois" | "trimestre" | "semestre" | "annee" | "perso" | "lancement";
export const V3_PERIODES: Record<V3Periode, string> = {
  semaine: "Cette semaine",
  mois: "Ce mois",
  trimestre: "Trimestre",
  semestre: "Semestre",
  annee: "Année",
  perso: "Personnalisée",
  lancement: "Depuis le lancement",
};

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function v3BornesPeriode(p: V3Periode, today: string, perso?: { du: string; au: string }): { du: string; au: string } {
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  const t = new Date(y, m - 1, d);
  if (p === "semaine") {
    const lundi = new Date(t);
    lundi.setDate(t.getDate() - ((t.getDay() + 6) % 7));
    const dim = new Date(lundi);
    dim.setDate(lundi.getDate() + 6);
    return { du: iso(lundi), au: iso(dim) };
  }
  if (p === "mois") return { du: iso(new Date(y, m - 1, 1)), au: iso(new Date(y, m, 0)) };
  if (p === "trimestre") {
    const q = Math.floor((m - 1) / 3) * 3;
    return { du: iso(new Date(y, q, 1)), au: iso(new Date(y, q + 3, 0)) };
  }
  if (p === "semestre") {
    const s = m <= 6 ? 0 : 6;
    return { du: iso(new Date(y, s, 1)), au: iso(new Date(y, s + 6, 0)) };
  }
  if (p === "annee") return { du: `${y}-01-01`, au: `${y}-12-31` };
  if (p === "perso" && perso?.du && perso?.au) return perso;
  return { du: "2000-01-01", au: "2100-12-31" };
}

export function v3JoursStage(s: Pick<V3Stage, "dateDebut" | "dateFin">): number {
  const a = new Date(`${s.dateDebut}T12:00:00Z`).getTime();
  const b = new Date(`${s.dateFin}T12:00:00Z`).getTime();
  return Math.round((b - a) / 86400000) + 1;
}

/* --------------------------- Indicateurs --------------------------- */

export type V3StagesKpi = {
  realises: number;
  programmes: number;
  journees: number;
  participations: number;
  participationsNonNominatives: number;
  joueursUniques: number;
  clubs: number;
  entraineurs: number;
  nuitees: number;
  heuresTerrains: number;
  coutConnu: number | null;
  stagesSansCout: number;
};

export function v3KpiStages(stages: V3Stage[], joueurs: Map<string, V3StageJoueur>): V3StagesKpi {
  const actifs = stages.filter((s) => s.statut === "realise" || s.statut === "programme");
  const uniques = new Set<string>();
  const clubs = new Set<string>();
  const staff = new Set<string>();
  let participations = 0;
  let nonNom = 0;
  let cout = 0;
  let avecCout = 0;
  for (const s of actifs) {
    participations += s.participants.length;
    if (!s.participants.length && s.effectifAnnonce) nonNom += s.effectifAnnonce;
    for (const p of s.participants) {
      uniques.add(p.joueurId);
      const club = joueurs.get(p.joueurId)?.club?.trim();
      if (club) clubs.add(club.toUpperCase());
    }
    for (const st of s.staff) staff.add(st.entraineurId ?? st.nom.toLowerCase());
    if (s.coutHebergement != null) {
      cout += s.coutHebergement;
      avecCout++;
    }
  }
  return {
    realises: stages.filter((s) => s.statut === "realise").length,
    programmes: stages.filter((s) => s.statut === "programme").length,
    journees: actifs.reduce((n, s) => n + v3JoursStage(s), 0),
    participations: participations + nonNom,
    participationsNonNominatives: nonNom,
    joueursUniques: uniques.size,
    clubs: clubs.size,
    entraineurs: staff.size,
    nuitees: actifs.reduce((n, s) => n + s.nuitees, 0),
    heuresTerrains: Math.round((actifs.reduce((n, s) => n + s.minutesTerrains, 0) / 60) * 10) / 10,
    coutConnu: avecCout ? cout : null,
    stagesSansCout: actifs.length - avecCout,
  };
}

export function v3StageDansPeriode(s: V3Stage, du: string, au: string): boolean {
  return s.dateDebut <= au && s.dateFin >= du;
}

/* --------------------------- Base des participants --------------------------- */

export type V3ParticipantFiche = {
  joueur: V3StageJoueur;
  stages: V3Stage[];
  premier: string;
  dernier: string;
  entraineurs: string[];
  observations: string[];
};

export function v3BaseParticipants(stages: V3Stage[], joueurs: Map<string, V3StageJoueur>): V3ParticipantFiche[] {
  const map = new Map<string, V3ParticipantFiche>();
  for (const s of [...stages].sort((a, b) => a.dateDebut.localeCompare(b.dateDebut))) {
    if (s.statut === "annule") continue;
    for (const p of s.participants) {
      const j = joueurs.get(p.joueurId);
      if (!j) continue;
      const f = map.get(j.id) ?? { joueur: j, stages: [], premier: s.dateDebut, dernier: s.dateDebut, entraineurs: [], observations: [] };
      f.stages.push(s);
      f.dernier = s.dateDebut;
      for (const st of s.staff) if (!f.entraineurs.includes(st.nom)) f.entraineurs.push(st.nom);
      if (p.observations) f.observations.push(p.observations);
      map.set(j.id, f);
    }
  }
  return [...map.values()].sort((a, b) => b.stages.length - a.stages.length || a.joueur.nom.localeCompare(b.joueur.nom, "fr"));
}

export function v3FormatDH(n: number | null): string {
  if (n == null) return "Non renseigné";
  return `${n.toLocaleString("fr-FR")} DH`;
}

export function v3PeriodeStage(s: Pick<V3Stage, "dateDebut" | "dateFin">): string {
  const f = (x: string) =>
    new Date(`${x}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return s.dateDebut === s.dateFin ? f(s.dateDebut) : `${f(s.dateDebut)} → ${f(s.dateFin)}`;
}
