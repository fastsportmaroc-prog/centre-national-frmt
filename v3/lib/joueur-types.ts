/** Espace joueur V1 — types et calculs partagés (serveur, client, Logistique). */

export type DemandeType = "hebergement" | "prolongation" | "modification_heb" | "annulation_heb" | "billet" | "modification_deplacement" | "profil";
export type DemandeStatut = "en_attente" | "en_cours" | "info_requise" | "validee" | "confirmee" | "refusee" | "annulee";

export const DEMANDE_TYPE_LABELS: Record<DemandeType, string> = {
  hebergement: "Réservation de chambre",
  prolongation: "Prolongation de séjour",
  modification_heb: "Modification de séjour",
  annulation_heb: "Annulation de séjour",
  billet: "Demande de billet",
  modification_deplacement: "Modification de déplacement",
  profil: "Modification de données officielles",
};
export const DEMANDE_TYPE_EMOJI: Record<DemandeType, string> = {
  hebergement: "🛏️",
  prolongation: "➕",
  modification_heb: "✏️",
  annulation_heb: "🚫",
  billet: "✈️",
  modification_deplacement: "🧳",
  profil: "🪪",
};

export const DEMANDE_STATUT_LABELS: Record<DemandeStatut, string> = {
  en_attente: "En attente",
  en_cours: "En cours de traitement",
  info_requise: "Informations complémentaires nécessaires",
  validee: "Validée",
  confirmee: "Réservation confirmée",
  refusee: "Refusée",
  annulee: "Annulée",
};
export const DEMANDE_STATUT_COULEURS: Record<DemandeStatut, { bg: string; fg: string }> = {
  en_attente: { bg: "#fef3c7", fg: "#92400e" },
  en_cours: { bg: "#e0f2fe", fg: "#0369a1" },
  info_requise: { bg: "#fde8e8", fg: "#c1272d" },
  validee: { bg: "#eef2ff", fg: "#3730a3" },
  confirmee: { bg: "#e8f5ee", fg: "#006233" },
  refusee: { bg: "#f1f5f9", fg: "#475569" },
  annulee: { bg: "#f1f5f9", fg: "#64748b" },
};
/** Précision demandée : une demande validée administrativement n'est pas encore une réservation confirmée. */
export const DEMANDE_STATUT_AIDE: Partial<Record<DemandeStatut, string>> = {
  validee: "Acceptée par la logistique — la réservation à l'hôtel n'est pas encore confirmée.",
  confirmee: "Réservation confirmée : chambre et code disponibles dans Hébergement.",
};

export const DEMANDES_OUVERTES: DemandeStatut[] = ["en_attente", "en_cours", "info_requise", "validee"];
export const demandeOuverte = (s: DemandeStatut) => DEMANDES_OUVERTES.includes(s);
export const demandeEnTraitement = (s: DemandeStatut) => s === "en_attente" || s === "en_cours" || s === "info_requise";

export type DemandeMessage = { id: string; auteur: "joueur" | "logistique"; texte: string; createdAt: string };
export type DemandeHisto = { id: number; ancien: string | null; nouveau: string | null; par: string | null; detail: string | null; at: string };

export type Demande = {
  id: string;
  joueurId: string;
  joueurNom: string;
  joueurCategorie: string | null;
  type: DemandeType;
  statut: DemandeStatut;
  dateArrivee: string | null;
  dateDepart: string | null;
  nuitees: number | null;
  motif: string | null;
  observations: string | null;
  details: Record<string, unknown>;
  sejourId: string | null;
  lettreLigneId: string | null;
  commentaire: string | null;
  traiteLe: string | null;
  createdAt: string;
  updatedAt: string;
  messages: DemandeMessage[];
  historique: DemandeHisto[];
};

/** Chambre et code : jamais présents dans les notifications, masqués après le séjour (base de données). */
export type AccesHebergement = {
  id: string;
  demandeId: string | null;
  sejourId: string | null;
  etablissement: string | null;
  chambre: string | null;
  code: string | null;
  consignes: string | null;
  dateArrivee: string;
  dateDepart: string;
  nuitees: number;
  version: number;
  updatedAt: string;
};

export type SejourJoueur = {
  sejourId: string;
  dateArrivee: string;
  dateDepart: string;
  nuitees: number;
  typeChambre: string;
  reference: string | null;
};

export type NotifJoueur = {
  id: string;
  source: "jr" | "programme";
  type: string;
  titre: string;
  corps: string | null;
  lien: string;
  lu: boolean;
  createdAt: string;
};

export type ProfilJoueur = {
  id: string;
  prenom: string;
  nom: string;
  photoUrl: string | null;
  categorie: string | null;
  club: string | null;
  licence: string | null;
  dateNaissance: string | null;
  telephone: string | null;
  email: string | null;
  adresse: string | null;
  passeport: string | null;
  mineur: boolean;
};

export type BilletDetails = { mode?: string; villeDepart?: string; destination?: string; dateAller?: string; dateRetour?: string; evenement?: string; bagages?: string };
export const BILLET_MODES: Record<string, string> = { avion: "Avion", train: "Train", autre: "Autre" };
export function billetResume(d: Record<string, unknown>): string {
  const b = d as BilletDetails;
  const mode = BILLET_MODES[b.mode ?? ""] ?? "Billet";
  return `${mode} · ${b.villeDepart ?? "?"} → ${b.destination ?? "?"} · ${jrDate(b.dateAller)}${b.dateRetour ? ` / retour ${jrDate(b.dateRetour)}` : " (aller simple)"}`;
}

/** Délai minimal d'une demande de chambre : 48 h avant l'arrivée, sauf motif exceptionnel. */
export const HEB_DELAI_JOURS = 2;
export const MOTIFS_HEB_NORMAUX = ["Entraînement", "Stage", "Personnel", "Autre"];
export const MOTIFS_HEB_EXCEPTION = ["Tournoi / compétition", "Retour de compétition", "Convocation fédérale", "Urgence médicale"];
export function jrPlusJours(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const hebHorsDelai = (arrivee: string, today: string) => !!arrivee && arrivee < jrPlusJours(today, HEB_DELAI_JOURS);

export const JR_BASE = "/v3/joueur";

export function nuitsEntre(a: string, b: string): number {
  if (!a || !b) return 0;
  const n = Math.round((new Date(`${b}T12:00:00Z`).getTime() - new Date(`${a}T12:00:00Z`).getTime()) / 86400000);
  return n > 0 ? n : 0;
}

const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
export function jrDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${Number(d)} ${MOIS[Number(m) - 1] ?? ""} ${y}`;
}
export function jrDateCourte(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [, m, d] = iso.slice(0, 10).split("-");
  return `${Number(d)} ${MOIS[Number(m) - 1] ?? ""}`;
}
export function jrHeure(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Casablanca" });
}

/** Le code n'est affiché que pendant le séjour (la base de données applique la même règle). */
export function accesActif(a: AccesHebergement, today: string): boolean {
  return today <= a.dateDepart;
}
