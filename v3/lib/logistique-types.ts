/** Espace Logistique — types et calculs partagés (client + serveur). Réservé au propriétaire. */

export type LogStatutLettre = "brouillon" | "validee" | "envoyee" | "confirmee" | "annulee";
/** Statut affiché : les séjours en cours / terminés sont déduits des dates. */
export type LogStatutAffiche = LogStatutLettre | "en_cours" | "termine";

export const LOG_STATUT_LABELS: Record<LogStatutAffiche, string> = {
  brouillon: "Brouillon",
  validee: "Validée",
  envoyee: "Envoyée",
  confirmee: "Réservation confirmée",
  en_cours: "Séjour en cours",
  termine: "Séjour terminé",
  annulee: "Annulée",
};

export const LOG_STATUT_COULEURS: Record<LogStatutAffiche, { bg: string; fg: string }> = {
  brouillon: { bg: "#f1f5f9", fg: "#475569" },
  validee: { bg: "#e0f2fe", fg: "#0369a1" },
  envoyee: { bg: "#ede9fe", fg: "#6d28d9" },
  confirmee: { bg: "#dcfce7", fg: "#15803d" },
  en_cours: { bg: "#fef3c7", fg: "#b45309" },
  termine: { bg: "#e5e7eb", fg: "#374151" },
  annulee: { bg: "#fee2e2", fg: "#b91c1c" },
};

/** Statuts qui alimentent l'Hébergement et l'Effectif. */
export const LOG_STATUTS_ACTIFS: LogStatutLettre[] = ["validee", "envoyee", "confirmee"];

export type LogEtablissement = {
  id: string;
  nom: string;
  ville: string | null;
  adresse: string | null;
  destinataire: string | null;
  email: string | null;
  telephone: string | null;
  contact: string | null;
  tarifDefaut: number;
  actif: boolean;
};

export type LogLigne = {
  id: string;
  ordre: number;
  beneficiaireType: "joueur" | "staff";
  personneKey: string; // j:<id> | e:<id> | l:<nom>
  joueurId: string | null;
  entraineurId: string | null;
  nomLibre: string | null;
  nom: string; // « Prénom NOM »
  prenom: string;
  nomFamille: string;
  photoUrl: string | null;
  qualite: string | null;
  dateArrivee: string;
  dateDepart: string;
  typeChambre: "individuelle" | "double";
  prixNuit: number;
  observations: string | null;
  statut: "active" | "annulee";
  sejourId: string | null;
  sejourImporte: boolean;
  factureId: string | null;
};

export type LogLettre = {
  id: string;
  reference: string;
  etablissementId: string | null;
  dateLettre: string;
  objet: string | null;
  statut: LogStatutLettre;
  afficherTarifs: boolean;
  observations: string | null;
  notesInternes: string | null;
  emailDestinataire: string | null;
  envoyeeLe: string | null;
  valideeLe: string | null;
  importee: boolean;
  createdAt: string;
  updatedAt: string;
  lignes: LogLigne[];
};

export type LogBillet = {
  id: string;
  beneficiaireType: "joueur" | "staff";
  personneKey: string | null;
  joueurId: string | null;
  entraineurId: string | null;
  nomLibre: string | null;
  nom: string; // personne rattachée (ou nom lu)
  nomPassager: string | null;
  sens: "aller" | "retour" | "autre";
  dateVol: string | null;
  heureDepart: string | null;
  heureArrivee: string | null;
  numeroVol: string | null;
  compagnie: string | null;
  origine: string | null;
  destination: string | null;
  pnr: string | null;
  source: "manuel" | "email" | "import";
  emailSujet: string | null;
  statut: "a_valider" | "valide" | "rejete";
  utiliserPourPresence: boolean;
  notes: string | null;
  /** Prix TTC du dossier (porté par le premier segment) lu sur le mail Zalagh Voyages. */
  prixTtc: number | null;
  prixParPersonne: boolean;
  devise: string | null;
  numeroBillet: string | null;
  /** true = billet émis (section BILLET du mail) ; false = simple réservation. */
  billetEmis: boolean;
  paiementStatut: "a_payer" | "partiel" | "paye";
  payeLe: string | null;
  montantPaye: number | null;
};

export type LogPresence = {
  id: string;
  type: "joueur" | "staff";
  personneKey: string;
  nom: string;
  photoUrl: string | null;
  fonction: string | null;
  dateArrivee: string;
  dateDepart: string | null;
  note: string | null;
  source: string; // manuel | lettre | billet
  lettreLigneId: string | null;
  billetId: string | null;
};

export type LogPersonne = {
  key: string; // j:<id> | e:<id>
  type: "joueur" | "staff";
  id: string;
  nom: string;
  prenom: string;
  nomFamille: string;
  fonction: string | null;
  categorie: string | null;
  photoUrl: string | null;
};

export type LogJournal = { id: number; lettreId: string | null; reference: string | null; action: string; detail: unknown; createdAt: string };

export type LogMessagerie = {
  connectee: boolean;
  fournisseur: string | null;
  adresse: string | null;
  filtre: string | null;
  note: string | null;
  /** Les identifiants OAuth Google sont présents sur le serveur. Le jeton n'est jamais envoyé au navigateur. */
  oauthPret: boolean;
};

export type LogLoad = {
  ready: boolean;
  error: string | null;
  today: string;
  etablissements: LogEtablissement[];
  lettres: LogLettre[];
  billets: LogBillet[];
  presences: LogPresence[];
  personnes: LogPersonne[];
  journal: LogJournal[];
  messagerie: LogMessagerie;
  signature: { nom: string; titre: string };
};

// ------------------------------------------------------------------ calculs

export function logNuits(a: string, b: string): number {
  if (!a || !b) return 0;
  const n = Math.round((new Date(`${b}T12:00:00Z`).getTime() - new Date(`${a}T12:00:00Z`).getTime()) / 86_400_000);
  return Math.max(0, n);
}

export function logPart(typeChambre: "individuelle" | "double"): number {
  return typeChambre === "double" ? 0.5 : 1;
}

export function logMontantLigne(l: Pick<LogLigne, "dateArrivee" | "dateDepart" | "prixNuit" | "typeChambre" | "statut">): number {
  if (l.statut === "annulee") return 0;
  return Math.round(logNuits(l.dateArrivee, l.dateDepart) * l.prixNuit * logPart(l.typeChambre) * 100) / 100;
}

export function logStatutAffiche(lettre: Pick<LogLettre, "statut" | "lignes">, today: string): LogStatutAffiche {
  if (lettre.statut === "brouillon" || lettre.statut === "annulee") return lettre.statut;
  const actives = lettre.lignes.filter((l) => l.statut === "active");
  if (!actives.length) return lettre.statut;
  const debut = actives.reduce((m, l) => (l.dateArrivee < m ? l.dateArrivee : m), actives[0]!.dateArrivee);
  const fin = actives.reduce((m, l) => (l.dateDepart > m ? l.dateDepart : m), actives[0]!.dateDepart);
  if (fin <= today) return "termine";
  if (debut <= today && (lettre.statut === "confirmee" || lettre.statut === "envoyee")) return "en_cours";
  return lettre.statut;
}

export function logLettreActive(l: Pick<LogLettre, "statut">): boolean {
  return LOG_STATUTS_ACTIFS.includes(l.statut);
}

/** Lignes qui comptent (lettre validée/envoyée/confirmée, ligne non annulée). */
export function logLignesActives(lettres: LogLettre[]): (LogLigne & { lettre: LogLettre })[] {
  return lettres
    .filter(logLettreActive)
    .flatMap((lettre) => lettre.lignes.filter((l) => l.statut === "active").map((l) => ({ ...l, lettre })));
}

const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const MOIS_LONG = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];

export function logDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MOIS[(m ?? 1) - 1]} ${y}`;
}

export function logDateCourte(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MOIS[(m ?? 1) - 1]}`;
}

export function logDateLongue(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d === 1 ? "1er" : d} ${MOIS_LONG[(m ?? 1) - 1]} ${y}`;
}

export function logJourSemaine(iso: string): string {
  const dt = new Date(`${iso}T12:00:00Z`);
  return JOURS[dt.getUTCDay()] ?? "";
}

export function logAjouterJours(iso: string, n: number): string {
  const dt = new Date(`${iso}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}

export function logDH(n: number): string {
  return `${Math.round(n).toLocaleString("fr-FR").replace(/ | /g, " ")} DH`;
}

export const LOG_QUALITES = ["Joueur", "Joueuse", "Coach", "Coach international", "Préparateur physique", "Kinésithérapeute", "Staff", "Accompagnateur"];
