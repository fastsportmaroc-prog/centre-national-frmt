"use server";

import { revalidatePath } from "next/cache";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { v3LogError } from "./log";
import {
  listMesNotifications,
  loadLectureProgramme,
  marquerNotificationLue,
  relancerNonLus,
} from "./notifications.server";
import type { V3LectureProgramme, V3Notification } from "./notifications-types";
import { v3AvertissementSansCompte } from "./notifications-types";
import { v3CanEditProgramme } from "./roles";
import { v3RoleFromSession } from "./roles.server";

export type V3NotificationsLoad = {
  notifications: V3Notification[];
  unread: number;
  error: string | null;
};

function failLecture(error: string): V3LectureProgramme {
  return {
    semaine: { lus: 0, total: 0, joueurs: [], error },
    seances: {},
    error,
  };
}

export async function listMesNotificationsAction(): Promise<V3NotificationsLoad> {
  const user = await getAuthUserFromServer();
  if (!user) return { notifications: [], unread: 0, error: "Non authentifié." };
  if (!isSupabaseConfigured()) return { notifications: [], unread: 0, error: "Supabase non configuré." };
  const result = await listMesNotifications(user.id);
  if (result.error) v3LogError("listMesNotificationsAction", result.error);
  return {
    notifications: result.notifications,
    unread: result.notifications.filter((n) => !n.lu).length,
    error: result.error,
  };
}

export async function marquerNotificationLueAction(
  notificationId: string
): Promise<{ ok: boolean; notification: V3Notification | null; error: string | null }> {
  const user = await getAuthUserFromServer();
  if (!user) return { ok: false, notification: null, error: "Non authentifié." };
  if (!notificationId) return { ok: false, notification: null, error: "Notification manquante." };
  const result = await marquerNotificationLue(user.id, notificationId);
  if (result.error) v3LogError("marquerNotificationLueAction", result.error);
  return {
    ok: Boolean(result.notification) && !result.error?.includes("introuvable"),
    notification: result.notification,
    error: result.error,
  };
}

export async function loadLectureProgrammeAction(programmeId: string): Promise<V3LectureProgramme> {
  const user = await getAuthUserFromServer();
  if (!user) return failLecture("Non authentifié.");
  if (!v3CanEditProgramme(await v3RoleFromSession(user))) return failLecture("Suivi réservé au coach et à l’admin.");
  if (!programmeId) return failLecture("Programme manquant.");
  const result = await loadLectureProgramme(programmeId);
  if (result.error) v3LogError("loadLectureProgrammeAction", result.error);
  return result;
}

export async function relancerNonLusAction(params: {
  cible: "semaine" | "seance";
  programmeId: string;
  seanceId?: string | null;
  confirmer: boolean;
}): Promise<{ ok: boolean; error: string | null; warnings: string[] }> {
  const user = await getAuthUserFromServer();
  if (!user) return { ok: false, error: "Non authentifié.", warnings: [] };
  if (!v3CanEditProgramme(await v3RoleFromSession(user))) {
    return { ok: false, error: "Relance réservée au coach et à l’admin.", warnings: [] };
  }
  if (!params.confirmer) {
    return { ok: false, error: "Coche la confirmation pour relancer les non-lus.", warnings: [] };
  }
  if (!params.programmeId) return { ok: false, error: "Programme manquant.", warnings: [] };
  if (params.cible === "seance" && !params.seanceId) {
    return { ok: false, error: "Séance manquante.", warnings: [] };
  }

  const result = await relancerNonLus({
    envoyePar: user.id,
    cible: params.cible,
    programmeId: params.programmeId,
    seanceId: params.seanceId,
  });
  if (result.error && result.sent === 0) {
    v3LogError("relancerNonLusAction", result.error);
    return { ok: false, error: result.error, warnings: [] };
  }
  const warnings: string[] = [];
  const sans = v3AvertissementSansCompte(result.sansCompte);
  if (sans) warnings.push(sans);
  if (result.error) warnings.push(result.error);
  revalidatePath("/v3/programme");
  revalidatePath("/v3/semaine");
  revalidatePath("/v3/aujourdhui");
  return { ok: true, error: null, warnings };
}
