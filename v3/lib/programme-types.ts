export type V3AxeRow = {
  id: string;
  cle: string;
  nom: string;
  emoji: string;
  couleur: string;
  lieu_requis: boolean;
};

export type V3SeanceView = {
  id: string;
  programmeId: string;
  dateSeance: string;
  heureDebut: string;
  dureeMinutes: number;
  axeId: string;
  axe2Id: string | null;
  axeNom: string;
  axeEmoji: string;
  axeCouleur: string;
  axeCle: string;
  lieuRequis: boolean;
  axe2Nom: string | null;
  axe2Emoji: string | null;
  terrainId: string | null;
  terrainNom: string | null;
  lieu: string | null;
  coachId: string | null;
  coachNom: string | null;
  coach2Id: string | null;
  coach2Nom: string | null;
  note: string | null;
  modifiee: boolean;
  annulee: boolean;
  statutProgramme: string;
  joueurs: { id: string; prenom: string; nom: string }[];
  /** Séance issue d'un stage (planifiée depuis la fiche du stage si stagePlanif). */
  stageId?: string | null;
  stageNom?: string | null;
  stageCategorie?: string | null;
  stagePlanif?: boolean;
};

export type V3Personne = {
  id: string;
  prenom: string;
  nom: string;
};

export type V3GroupeRecent = {
  joueurIds: string[];
  label: string;
};

export type V3ProgrammeSemaine = {
  id: string;
  titre: string;
  statut: string;
  dateDebut: string;
  dateFin: string;
};

export type V3ProgrammeLoad = {
  ready: boolean;
  error: string | null;
  axes: V3AxeRow[];
  seances: V3SeanceView[];
  programme: V3ProgrammeSemaine | null;
  joueurs: V3Personne[];
  coachs: V3Personne[];
  groupesRecents: V3GroupeRecent[];
};
