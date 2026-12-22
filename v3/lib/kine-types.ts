export type KineStatutRdv = "prevu" | "effectue" | "annule";
export type KineStatutBlessure = "en_cours" | "cloturee";

export type KineRdv = {
  id: string;
  joueurId: string;
  joueurNom: string;
  dateRdv: string;
  heureDebut: string;
  dureeMinutes: number;
  observation: string | null;
  statut: KineStatutRdv;
};

export type KineSoin = {
  id: string;
  blessureId: string | null;
  dateSoin: string;
  traitement: string;
  observations: string | null;
  documentPath: string | null;
};

export type KineBlessure = {
  id: string;
  dateBlessure: string;
  zone: string;
  description: string | null;
  statut: KineStatutBlessure;
  documentPath: string | null;
};

export type KineDossier = { blessures: KineBlessure[]; soins: KineSoin[] };

export type KineResult = { ok: boolean; error: string | null; warnings: string[] };

export type KineRdvInput = {
  id?: string;
  joueurId: string;
  dateRdv: string;
  heureDebut: string;
  dureeMinutes: number;
  observation: string | null;
};

export const KINE_ZONES = [
  "Épaule", "Coude", "Poignet / main", "Dos / lombaires", "Cervicales", "Abdominaux / hanche",
  "Cuisse", "Genou", "Mollet / tendon d'Achille", "Cheville", "Pied", "Autre",
];
