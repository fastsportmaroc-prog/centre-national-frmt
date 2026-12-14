/** Hébergement FOS Agri — types et calculs partagés (client + serveur). */

export const V3_HEB_PRIX_NUIT = 500;

export type V3HebStatutFacture = "reglee" | "partielle" | "a_regler" | "non_renseigne";

export const V3_HEB_STATUT_LABELS: Record<V3HebStatutFacture, string> = {
  reglee: "Réglée",
  partielle: "Partiellement réglée",
  a_regler: "À régler",
  non_renseigne: "Non renseigné",
};

export type V3HebFacture = {
  id: string;
  numero: string;
  dateFacture: string | null;
  montant: number;
  statut: V3HebStatutFacture;
  hasPdf: boolean;
  notes: string | null;
  periodeDebut: string | null;
  periodeFin: string | null;
  montantRegle: number;
  dateReglement: string | null;
  hasJustificatif: boolean;
};

export type V3HebSejour = {
  id: string;
  beneficiaireType: "joueur" | "staff";
  personneKey: string;
  nom: string;
  photoUrl: string | null;
  dateArrivee: string;
  dateDepart: string;
  typeChambre: "individuelle" | "double";
  nbNuitees: number;
  montant: number;
  factureId: string | null;
  factureNumero: string | null;
  referenceLettre: string | null;
  notes: string | null;
};

export type V3HebPersonneOption = {
  key: string;
  type: "joueur" | "staff";
  id: string;
  nom: string;
};

export type V3HebLoad = {
  ready: boolean;
  error: string | null;
  sejours: V3HebSejour[];
  factures: V3HebFacture[];
  personnes: V3HebPersonneOption[];
};

export type V3HebFiltres = {
  annee: string; // "" = toutes
  mois: string; // "" = tous, sinon "01".."12"
  type: "tous" | "joueur" | "staff";
  personne: string; // "" = tous, sinon personneKey
};

export const V3_MOIS_FR = [
  "Janvier",
  "Février",
  "Mars",
  "Avril",
  "Mai",
  "Juin",
  "Juillet",
  "Août",
  "Septembre",
  "Octobre",
  "Novembre",
  "Décembre",
];

export function v3HebNuitees(arrivee: string, depart: string): number {
  const a = Date.UTC(+arrivee.slice(0, 4), +arrivee.slice(5, 7) - 1, +arrivee.slice(8, 10));
  const d = Date.UTC(+depart.slice(0, 4), +depart.slice(5, 7) - 1, +depart.slice(8, 10));
  const n = Math.round((d - a) / 86400000);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function v3HebMontant(nuitees: number, typeChambre: "individuelle" | "double", partagee: boolean): number {
  const part = typeChambre === "double" && partagee ? 0.5 : 1;
  return nuitees * V3_HEB_PRIX_NUIT * part;
}

export function v3Dh(n: number): string {
  return `${Math.round(n).toLocaleString("fr-FR")} DH`;
}

export function v3DateFr(iso: string | null): string {
  if (!iso) return "—";
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/** Mois comptable d'un séjour = mois de la date d'arrivée (AAAA-MM). */
export function v3HebMoisCle(s: V3HebSejour): string {
  return s.dateArrivee.slice(0, 7);
}

export function v3HebMoisLabel(cle: string): string {
  const m = Number(cle.slice(5, 7));
  return `${V3_MOIS_FR[m - 1] ?? cle} ${cle.slice(0, 4)}`;
}

export function v3HebFiltrer(sejours: V3HebSejour[], f: V3HebFiltres): V3HebSejour[] {
  return sejours.filter((s) => {
    if (f.annee && s.dateArrivee.slice(0, 4) !== f.annee) return false;
    if (f.mois && s.dateArrivee.slice(5, 7) !== f.mois) return false;
    if (f.type !== "tous" && s.beneficiaireType !== f.type) return false;
    if (f.personne && s.personneKey !== f.personne) return false;
    return true;
  });
}

export type V3HebSituation = {
  totalDepenses: number;
  nuitees: number;
  joueurs: number;
  staff: number;
  facturesReglees: number;
  resteARegler: number;
};

/**
 * Reste à régler = dépenses des séjours (filtrés) − montant des factures réglées
 * qui couvrent ces séjours. Les factures non liées comptent au niveau global uniquement.
 */
export function v3HebSituation(
  sejours: V3HebSejour[],
  factures: V3HebFacture[],
  global: boolean,
): V3HebSituation {
  let total = 0;
  let nuitees = 0;
  let joueurs = 0;
  let staff = 0;
  for (const s of sejours) {
    total += s.montant;
    nuitees += s.nbNuitees;
    if (s.beneficiaireType === "joueur") joueurs += s.montant;
    else staff += s.montant;
  }
  // Montant réglé = règlements enregistrés sur les factures (onglet Factures, gestion interne FRMT).
  const ratio = new Map(
    factures.map((f) => [f.id, f.montant > 0 ? Math.min(1, f.montantRegle / f.montant) : f.montantRegle > 0 ? 1 : 0]),
  );
  let facturesReglees: number;
  if (global) {
    facturesReglees = factures.reduce((a, f) => a + f.montantRegle, 0);
  } else {
    facturesReglees = sejours.reduce((a, s) => a + (s.factureId ? s.montant * (ratio.get(s.factureId) ?? 0) : 0), 0);
  }
  return {
    totalDepenses: total,
    nuitees,
    joueurs,
    staff,
    facturesReglees,
    resteARegler: Math.max(0, total - facturesReglees),
  };
}

export type V3HebLigneMois = {
  cle: string;
  label: string;
  nuitees: number;
  joueurs: number;
  staff: number;
  total: number;
};

export function v3HebParMois(sejours: V3HebSejour[]): V3HebLigneMois[] {
  const map = new Map<string, V3HebLigneMois>();
  for (const s of sejours) {
    const cle = v3HebMoisCle(s);
    const row = map.get(cle) ?? { cle, label: v3HebMoisLabel(cle), nuitees: 0, joueurs: 0, staff: 0, total: 0 };
    row.nuitees += s.nbNuitees;
    if (s.beneficiaireType === "joueur") row.joueurs += s.montant;
    else row.staff += s.montant;
    row.total += s.montant;
    map.set(cle, row);
  }
  return [...map.values()].sort((a, b) => a.cle.localeCompare(b.cle));
}

export type V3HebLignePersonne = {
  key: string;
  nom: string;
  type: "joueur" | "staff";
  photoUrl: string | null;
  nuitees: number;
  nuiteesPeriode: number;
  sejoursPeriode: number;
  montantPeriode: number;
  cumul: number;
  sejours: V3HebSejour[];
};

/** cumul = depuis le lancement (tous les séjours), montantPeriode = séjours filtrés. */
export function v3HebParPersonne(
  tous: V3HebSejour[],
  filtres: V3HebSejour[],
  type: "joueur" | "staff",
  _facturesReglees: Set<string> = new Set(),
  periodeActive = false,
): V3HebLignePersonne[] {
  const map = new Map<string, V3HebLignePersonne>();
  for (const s of tous) {
    if (s.beneficiaireType !== type) continue;
    const row =
      map.get(s.personneKey) ??
      ({
        key: s.personneKey,
        nom: s.nom,
        type,
        photoUrl: s.photoUrl,
        nuitees: 0,
        nuiteesPeriode: 0,
        sejoursPeriode: 0,
        montantPeriode: 0,
        cumul: 0,
        sejours: [],
      } as V3HebLignePersonne);
    row.nuitees += s.nbNuitees;
    row.cumul += s.montant;
    row.sejours.push(s);
    map.set(s.personneKey, row);
  }
  const ids = new Set(filtres.map((s) => s.id));
  for (const row of map.values()) {
    const periode = row.sejours.filter((s) => ids.has(s.id));
    row.montantPeriode = periode.reduce((a, s) => a + s.montant, 0);
    row.nuiteesPeriode = periode.reduce((a, s) => a + s.nbNuitees, 0);
    row.sejoursPeriode = periode.length;
    row.sejours.sort((a, b) => b.dateArrivee.localeCompare(a.dateArrivee));
  }
  const rows = [...map.values()];
  if (periodeActive) {
    // Filtre mois / année / personne : seules les personnes hébergées sur la période, triées par montant.
    return rows
      .filter((r) => r.montantPeriode > 0 && filtres.some((s) => s.personneKey === r.key))
      .sort((a, b) => b.montantPeriode - a.montantPeriode || a.nom.localeCompare(b.nom, "fr"));
  }
  return rows.sort((a, b) => b.cumul - a.cumul || a.nom.localeCompare(b.nom, "fr"));
}
