/**
 * Registre des rubriques de CNE Planning.
 * Toute rubrique ajoutée ici apparaît automatiquement dans « Utilisateurs et permissions »
 * (synchronisée en base) et reste refusée à tous tant qu'un administrateur ne l'a pas accordée.
 */

export type V3Action = "voir" | "ajouter" | "modifier" | "supprimer" | "exporter";
export type V3Perimetre = "perso" | "attribues" | "categorie" | "tout";
export type V3Sensible = "medical" | "financier" | null;

export type V3Module = {
  code: string;
  parent: string | null;
  libelle: string;
  description: string;
  emoji: string;
  /** Actions proposées dans la matrice (l'accès est toujours proposé). */
  actions: V3Action[];
  /** Le périmètre des données a un sens pour cette rubrique. */
  perimetre: boolean;
  sensible: V3Sensible;
  /** Rubrique pas encore livrée : réglable dès maintenant, invisible dans le menu. */
  bientot?: boolean;
};

const TOUT: V3Action[] = ["voir", "ajouter", "modifier", "supprimer", "exporter"];

export const V3_MODULES: V3Module[] = [
  { code: "effectif", parent: null, libelle: "Effectif", description: "Joueurs et staff présents au Centre", emoji: "👥", actions: TOUT, perimetre: true, sensible: null },
  { code: "programme", parent: null, libelle: "Programme", description: "Séances d'entraînement de la semaine", emoji: "📋", actions: TOUT, perimetre: true, sensible: null },
  { code: "programme.autres", parent: "programme", libelle: "Séances des autres coachs", description: "Modifier ou annuler les séances créées par d'autres coachs (sans cette autorisation, un coach ne gère que les siennes)", emoji: "🧑‍🏫", actions: ["modifier", "supprimer"], perimetre: false, sensible: null },
  { code: "terrains", parent: null, libelle: "Terrains & Infra", description: "Occupation des terrains et salles", emoji: "🎾", actions: ["voir"], perimetre: false, sensible: null },
  { code: "notifications", parent: null, libelle: "Notifications", description: "Notifications du compte (menu et page dédiée)", emoji: "🔔", actions: ["voir"], perimetre: false, sensible: null },
  { code: "profil", parent: null, libelle: "Profil", description: "Page « Mon profil » du compte", emoji: "👤", actions: ["voir"], perimetre: false, sensible: null },
  { code: "stages", parent: null, libelle: "Stages nationaux", description: "Stages, participants et encadrement", emoji: "🏆", actions: TOUT, perimetre: false, sensible: null },
  { code: "stages.vue", parent: "stages", libelle: "Vue d'ensemble", description: "Indicateurs et graphiques", emoji: "📊", actions: ["voir"], perimetre: false, sensible: null },
  { code: "stages.liste", parent: "stages", libelle: "Liste et calendrier", description: "Fiches de stage", emoji: "🗓️", actions: ["voir"], perimetre: false, sensible: null },
  { code: "stages.categories", parent: "stages", libelle: "Catégories", description: "Analyse par catégorie", emoji: "🏷️", actions: ["voir"], perimetre: false, sensible: null },
  { code: "stages.clubs", parent: "stages", libelle: "Clubs", description: "Représentation des clubs", emoji: "🏟️", actions: ["voir"], perimetre: false, sensible: null },
  { code: "stages.entraineurs", parent: "stages", libelle: "Entraîneurs", description: "Encadrement des stages", emoji: "🧑‍🏫", actions: ["voir"], perimetre: false, sensible: null },
  { code: "stages.participants", parent: "stages", libelle: "Participants", description: "Parcours des joueurs en stage", emoji: "🎽", actions: ["voir"], perimetre: false, sensible: null },
  { code: "competition", parent: null, libelle: "En compétition", description: "Joueurs en déplacement pour une compétition", emoji: "🌍", actions: TOUT, perimetre: true, sensible: null },
  { code: "competition.interne", parent: "competition", libelle: "Observations internes", description: "Notes internes sur les déplacements", emoji: "🔒", actions: ["voir", "modifier"], perimetre: false, sensible: null },
  { code: "espace_joueur", parent: null, libelle: "Espace joueur", description: "Accueil, demandes d'hébergement, notifications et profil du joueur", emoji: "🎾", actions: ["voir", "ajouter", "modifier"], perimetre: true, sensible: null },
  { code: "performance", parent: null, libelle: "Performance", description: "Suivi quotidien et données WHOOP", emoji: "⚡", actions: TOUT, perimetre: true, sensible: null },
  { code: "performance.whoop", parent: "performance", libelle: "Connexions WHOOP", description: "Consentements, liaison et synchronisation", emoji: "⌚", actions: ["voir", "modifier"], perimetre: false, sensible: null },
  { code: "hebergement", parent: null, libelle: "Hébergement", description: "Séjours et nuitées", emoji: "🛏️", actions: TOUT, perimetre: false, sensible: null },
  { code: "hebergement.factures", parent: "hebergement", libelle: "Factures et règlements", description: "Factures d'hébergement et paiements", emoji: "🧾", actions: TOUT, perimetre: false, sensible: "financier" },
  { code: "restauration", parent: null, libelle: "Restauration", description: "Repas et QR repas", emoji: "🍽️", actions: TOUT, perimetre: true, sensible: null },
  { code: "restauration.scan", parent: "restauration", libelle: "Scan repas", description: "Validation des repas par le traiteur", emoji: "📷", actions: ["voir", "ajouter"], perimetre: false, sensible: null },
  { code: "restauration.factures", parent: "restauration", libelle: "Factures restauration", description: "Factures du traiteur", emoji: "🧾", actions: TOUT, perimetre: false, sensible: "financier", bientot: true },
  { code: "personnes", parent: null, libelle: "Fiches joueurs et coachs", description: "Ajout de joueurs et d'entraîneurs", emoji: "🪪", actions: ["voir", "ajouter"], perimetre: false, sensible: null },
  { code: "kine", parent: null, libelle: "Kinésithérapie", description: "Planning des soins et suivi des joueurs", emoji: "🩺", actions: TOUT, perimetre: false, sensible: "medical" },
  { code: "kine.planning", parent: "kine", libelle: "Planning des soins", description: "Rendez-vous de soins du kinésithérapeute", emoji: "📅", actions: TOUT, perimetre: false, sensible: null },
  { code: "kine.dossiers", parent: "kine", libelle: "Suivi médical confidentiel", description: "Blessures, soins et documents : écriture réservée au kinésithérapeute, consultation pour les responsables habilités", emoji: "🔒", actions: ["voir", "ajouter", "modifier"], perimetre: false, sensible: "medical" },
  { code: "kine.historique", parent: "kine", libelle: "Historique des interventions", description: "Interventions passées", emoji: "🗂️", actions: ["voir", "exporter"], perimetre: true, sensible: "medical", bientot: true },
  { code: "prepa", parent: null, libelle: "Préparation physique", description: "Module préparateur physique", emoji: "🏋️", actions: TOUT, perimetre: true, sensible: null, bientot: true },
  { code: "prepa.programme", parent: "prepa", libelle: "Programme physique", description: "Séances physiques", emoji: "📋", actions: TOUT, perimetre: true, sensible: null, bientot: true },
  { code: "prepa.evaluations", parent: "prepa", libelle: "Évaluations physiques", description: "Tests et mesures", emoji: "📏", actions: TOUT, perimetre: true, sensible: null, bientot: true },
];

export const V3_MODULE_MAP = new Map(V3_MODULES.map((m) => [m.code, m]));

export const V3_PERIMETRES: { value: V3Perimetre; label: string }[] = [
  { value: "perso", label: "Ses données" },
  { value: "attribues", label: "Joueurs attribués" },
  { value: "categorie", label: "Catégories attribuées" },
  { value: "tout", label: "Toutes les données" },
];

export const V3_ACTION_LABELS: Record<V3Action, string> = {
  voir: "Consultation",
  ajouter: "Ajout",
  modifier: "Modification",
  supprimer: "Suppression",
  exporter: "Exportation",
};

/** Ligne de permission pour une rubrique. Absence de ligne = aucun accès. */
export type V3Permission = {
  acces: boolean;
  voir: boolean;
  ajouter: boolean;
  modifier: boolean;
  supprimer: boolean;
  exporter: boolean;
  perimetre: V3Perimetre;
};

export const V3_PERM_VIDE: V3Permission = { acces: false, voir: false, ajouter: false, modifier: false, supprimer: false, exporter: false, perimetre: "tout" };
export const V3_PERM_TOTALE: V3Permission = { acces: true, voir: true, ajouter: true, modifier: true, supprimer: true, exporter: true, perimetre: "tout" };

/** Permissions effectives (sérialisables, transmises au navigateur). */
export type V3AccesClient = {
  proprietaire: boolean;
  perms: Record<string, V3Permission>;
};

/** Vrai si la rubrique (et sa rubrique parente) est accessible avec l'action demandée. */
export function v3PeutClient(acces: V3AccesClient | null | undefined, code: string, action: V3Action | "acces" = "voir"): boolean {
  if (!acces) return false;
  if (acces.proprietaire) return true;
  const mod = V3_MODULE_MAP.get(code);
  if (mod?.parent && !v3PeutClient(acces, mod.parent, "acces")) return false;
  const p = acces.perms[code];
  if (!p || !p.acces) return false;
  if (action === "acces") return true;
  if (action === "voir") return p.voir || p.ajouter || p.modifier || p.supprimer;
  return p[action];
}

export function v3PerimetreClient(acces: V3AccesClient | null | undefined, code: string): V3Perimetre | null {
  if (!acces) return null;
  if (acces.proprietaire) return "tout";
  const p = acces.perms[code];
  return p?.acces ? p.perimetre : null;
}
