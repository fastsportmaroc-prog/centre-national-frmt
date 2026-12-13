export type V3NotificationType = "publication" | "changement" | "annulation" | "rappel_matin";

export type V3Notification = {
  id: string;
  userId: string;
  type: V3NotificationType;
  titre: string;
  corps: string | null;
  lu: boolean;
  luAt: string | null;
  seanceId: string | null;
  programmeId: string | null;
  envoyePar: string | null;
  createdAt: string;
};

export type V3JoueurLecture = {
  joueurId: string;
  prenom: string;
  nom: string;
  userId: string | null;
  lu: boolean;
  luAt: string | null;
  sansCompte: boolean;
};

export type V3LectureStats = {
  lus: number;
  total: number;
  joueurs: V3JoueurLecture[];
  error: string | null;
};

export type V3LectureProgramme = {
  semaine: V3LectureStats;
  seances: Record<string, V3LectureStats>;
  error: string | null;
};

export type V3NotifyResult = {
  sent: number;
  sansCompte: string[];
  error: string | null;
};

export function v3AvertissementSansCompte(noms: string[]): string | null {
  if (!noms.length) return null;
  return `${noms.length} joueur${noms.length > 1 ? "s" : ""} sans compte, non notifiés : ${noms.join(", ")}`;
}

export function v3FormatHeureLecture(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

export function v3LabelTypeNotification(type: string): string {
  if (type === "publication") return "Publication";
  if (type === "changement") return "Changement";
  if (type === "annulation") return "Annulation";
  if (type === "rappel_matin") return "Rappel";
  return "Notification";
}
