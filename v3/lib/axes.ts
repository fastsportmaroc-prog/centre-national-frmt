/** Axes par défaut — miroir de app_axes (seed migration 065). */

export type V3Axe = {
  key: string;
  nom: string;
  emoji: string;
  couleur: string;
  lieuRequis: boolean;
};

export const V3_AXES_DEFAUT: V3Axe[] = [
  {
    key: "physique_salle",
    nom: "Physique (salle)",
    emoji: "🏋️",
    couleur: "#7c3aed",
    lieuRequis: false,
  },
  {
    key: "physique_exterieur",
    nom: "Physique extérieur",
    emoji: "🏃",
    couleur: "#ea580c",
    lieuRequis: false,
  },
  {
    key: "tennis",
    nom: "Tennis",
    emoji: "🎾",
    couleur: "#16a34a",
    lieuRequis: true,
  },
  {
    key: "kine",
    nom: "Kiné & soins",
    emoji: "💆",
    couleur: "#0284c7",
    lieuRequis: false,
  },
];
