/** Comptes et autorisations (page Paramètres, réservée au propriétaire). */

/** Rôles attribuables depuis Paramètres (limités aux valeurs autorisées par la base). */
export type V3CompteRole = "admin" | "coach" | "consultation" | "joueur";

export const V3_COMPTE_ROLES: { value: V3CompteRole; label: string; detail: string }[] = [
  { value: "admin", label: "Administrateur", detail: "Accès complet : Effectif, Programme, Terrains, Stages, Performance, Hébergement, Repas. Peut modifier." },
  { value: "coach", label: "Coach", detail: "Programme (création et modification des séances), Terrains, Performance, Aujourd'hui." },
  { value: "consultation", label: "Consultation", detail: "Lecture seule : Effectif, Programme, Terrains, Performance, Hébergement. Aucune modification." },
  { value: "joueur", label: "Joueur", detail: "Son programme du jour et de la semaine, ses performances, son QR repas." },
];

export const V3_COMPTE_ROLE_LABEL: Record<V3CompteRole, string> = {
  admin: "Admin",
  coach: "Coach",
  consultation: "Consultation",
  joueur: "Joueur",
};

/** Matrice affichée dans Paramètres — reflète v3NavForRole / roles.ts. */
export const V3_MATRICE: { module: string; admin: string; coach: string; consultation: string; joueur: string }[] = [
  { module: "Effectif", admin: "Modifier", coach: "Voir", consultation: "Voir", joueur: "—" },
  { module: "Programme", admin: "Modifier", coach: "Modifier", consultation: "Voir", joueur: "Le sien" },
  { module: "Terrains & Infra", admin: "Modifier", coach: "Voir", consultation: "Voir", joueur: "—" },
  { module: "Stages", admin: "Modifier", coach: "—", consultation: "—", joueur: "—" },
  { module: "Performance", admin: "Modifier", coach: "Modifier", consultation: "Voir", joueur: "Les siennes" },
  { module: "Hébergement", admin: "Modifier", coach: "—", consultation: "Voir", joueur: "—" },
  { module: "Repas", admin: "Modifier", coach: "—", consultation: "—", joueur: "QR repas" },
  { module: "Partage WhatsApp", admin: "Oui", coach: "Oui", consultation: "—", joueur: "—" },
];

export type V3Compte = {
  id: string;
  email: string;
  nom: string | null;
  role: V3CompteRole;
  /** Rôle forcé par le code (compte super-admin) : non modifiable ici. */
  roleVerrouille: boolean;
  actif: boolean;
  creeLe: string | null;
  derniereConnexion: string | null;
  telephonesPush: number;
  notif20h: boolean;
  estMoi: boolean;
};

export type V3ComptesLoad = { ready: boolean; error: string | null; comptes: V3Compte[] };

export type V3CompteResult = { ok: boolean; error: string | null; message?: string };
