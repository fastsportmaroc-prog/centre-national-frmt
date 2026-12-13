import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { v3CreneauAffiche, v3NomComplet } from "./format";
import { v3NomLieu } from "./lieux";
import { v3LogError } from "./log";
import type {
  V3JoueurLecture,
  V3LectureProgramme,
  V3LectureStats,
  V3Notification,
  V3NotificationType,
  V3NotifyResult,
} from "./notifications-types";

export type V3SeanceSnap = {
  id: string;
  programmeId: string;
  statut: string;
  dateSeance: string;
  heureDebut: string;
  dureeMinutes: number;
  axeNom: string;
  axe2Nom: string | null;
  terrainNom: string | null;
  lieu: string | null;
  joueurIds: string[];
  annulee: boolean;
};

type JoueurContact = {
  id: string;
  prenom: string;
  nom: string;
  email: string | null;
};

type NotifRow = {
  id: string;
  user_id: string;
  type: string;
  titre: string;
  corps: string | null;
  lu: boolean;
  lu_at?: string | null;
  seance_id: string | null;
  programme_id?: string | null;
  envoye_par?: string | null;
  created_at: string;
};

const NOTIF_SELECT =
  "id, user_id, type, titre, corps, lu, lu_at, seance_id, programme_id, envoye_par, created_at";
const NOTIF_SELECT_FALLBACK = "id, user_id, type, titre, corps, lu, seance_id, created_at";

function isMissingColumn(message: string): boolean {
  const m = message.toLowerCase();
  return m.includes("lu_at") || m.includes("programme_id") || m.includes("envoye_par") || m.includes("column");
}

function mapNotification(row: NotifRow): V3Notification {
  const type = row.type as V3NotificationType;
  return {
    id: row.id,
    userId: row.user_id,
    type:
      type === "publication" || type === "changement" || type === "annulation" || type === "rappel_matin"
        ? type
        : "changement",
    titre: row.titre,
    corps: row.corps,
    lu: Boolean(row.lu),
    luAt: row.lu_at ?? null,
    seanceId: row.seance_id,
    programmeId: row.programme_id ?? null,
    envoyePar: row.envoye_par ?? null,
    createdAt: row.created_at,
  };
}

function lieuSnap(s: V3SeanceSnap): string {
  if (s.terrainNom && s.lieu && s.lieu !== s.terrainNom) return `${s.terrainNom} · ${s.lieu}`;
  return s.terrainNom || s.lieu || "";
}

function axeLabel(s: V3SeanceSnap): string {
  return s.axe2Nom ? `${s.axeNom} + ${s.axe2Nom}` : s.axeNom;
}

export function describeChangement(before: V3SeanceSnap | null, after: V3SeanceSnap): string {
  const axe = axeLabel(after);
  const lieuAfter = lieuSnap(after);
  if (!before) {
    return `Nouvelle séance : ${axe} ${v3CreneauAffiche(after.heureDebut, after.dureeMinutes)}${lieuAfter ? `, ${lieuAfter}` : ""}`;
  }
  const lieuBefore = lieuSnap(before);
  const axeBefore = axeLabel(before);
  if (before.heureDebut !== after.heureDebut && lieuBefore === lieuAfter && axeBefore === axe) {
    return `${axe} ${v3CreneauAffiche(before.heureDebut, before.dureeMinutes)} → ${v3CreneauAffiche(after.heureDebut, after.dureeMinutes)}${lieuAfter ? `, ${lieuAfter}` : ""}`;
  }
  const parts: string[] = [];
  if (axeBefore !== axe) parts.push(`${axeBefore} → ${axe}`);
  else parts.push(axe);
  if (before.heureDebut !== after.heureDebut || before.dureeMinutes !== after.dureeMinutes) {
    parts.push(
      `${v3CreneauAffiche(before.heureDebut, before.dureeMinutes)} → ${v3CreneauAffiche(after.heureDebut, after.dureeMinutes)}`
    );
  } else parts.push(v3CreneauAffiche(after.heureDebut, after.dureeMinutes));
  if (lieuBefore !== lieuAfter) {
    if (lieuBefore && lieuAfter) parts.push(`${lieuBefore} → ${lieuAfter}`);
    else if (lieuAfter) parts.push(lieuAfter);
    else if (lieuBefore) parts.push(`${lieuBefore} retiré`);
  } else if (lieuAfter) {
    parts.push(lieuAfter);
  }
  return parts.join(", ");
}

export function describeAnnulation(snap: V3SeanceSnap): string {
  const lieu = lieuSnap(snap);
  return `${axeLabel(snap)} ${v3CreneauAffiche(snap.heureDebut, snap.dureeMinutes)}${lieu ? `, ${lieu}` : ""} annulée`;
}

async function selectNotifications(
  supabase: SupabaseClient,
  apply: (q: ReturnType<SupabaseClient["from"]>) => ReturnType<SupabaseClient["from"]> | unknown
): Promise<{ rows: NotifRow[]; error: string | null }> {
  const run = async (cols: string) => {
    const base = supabase.from("app_notifications").select(cols);
    return (await apply(base as never)) as { data: NotifRow[] | null; error: { message: string } | null };
  };
  const first = await run(NOTIF_SELECT);
  if (!first.error) return { rows: first.data ?? [], error: null };
  v3LogError("app_notifications select", first.error);
  if (isMissingColumn(first.error.message)) {
    const fallback = await run(NOTIF_SELECT_FALLBACK);
    if (fallback.error) {
      v3LogError("app_notifications select fallback", fallback.error);
      return { rows: [], error: fallback.error.message };
    }
    return { rows: fallback.data ?? [], error: null };
  }
  return { rows: [], error: first.error.message };
}

export async function loadSeanceSnap(seanceId: string): Promise<V3SeanceSnap | null> {
  const supabase = await getSupabaseServerDataClient();
  const { data, error } = await supabase
    .from("app_seances")
    .select(
      "id, programme_id, date_seance, heure_debut, duree_minutes, axe_id, axe2_id, terrain_id, lieu, annulee"
    )
    .eq("id", seanceId)
    .maybeSingle();
  if (error) {
    v3LogError("loadSeanceSnap app_seances", error);
    return null;
  }
  if (!data) return null;

  const [{ data: programme, error: progError }, { data: liens, error: lienError }, { data: axes, error: axeError }, { data: terrains, error: terrError }] =
    await Promise.all([
      supabase.from("app_programmes").select("id, statut").eq("id", data.programme_id).maybeSingle(),
      supabase.from("app_seance_joueurs").select("joueur_id").eq("seance_id", seanceId),
      supabase.from("app_axes").select("id, nom"),
      supabase.from("infrastructures").select("id, nom, surface"),
    ]);
  if (progError) v3LogError("loadSeanceSnap app_programmes", progError);
  if (lienError) v3LogError("loadSeanceSnap app_seance_joueurs", lienError);
  if (axeError) v3LogError("loadSeanceSnap app_axes", axeError);
  if (terrError) v3LogError("loadSeanceSnap infrastructures", terrError);

  const axeById = new Map((axes ?? []).map((a) => [a.id as string, a.nom as string]));
  const terrain = (terrains ?? []).find((t) => t.id === data.terrain_id);

  return {
    id: data.id as string,
    programmeId: data.programme_id as string,
    statut: (programme?.statut as string) ?? "brouillon",
    dateSeance: data.date_seance as string,
    heureDebut: String(data.heure_debut ?? "").slice(0, 5),
    dureeMinutes: Number(data.duree_minutes ?? 60),
    axeNom: axeById.get(data.axe_id as string) ?? "Séance",
    axe2Nom: data.axe2_id ? axeById.get(data.axe2_id as string) ?? null : null,
    terrainNom: data.terrain_id
      ? v3NomLieu(data.terrain_id as string, (terrain?.nom as string) ?? null, (terrain?.surface as string) ?? null)
      : null,
    lieu: (data.lieu as string) ?? null,
    joueurIds: (liens ?? []).map((l) => l.joueur_id as string),
    annulee: Boolean(data.annulee),
  };
}

async function loadJoueurContacts(joueurIds: string[]): Promise<JoueurContact[]> {
  const unique = [...new Set(joueurIds.filter(Boolean))];
  if (!unique.length) return [];
  const supabase = await getSupabaseServerDataClient();
  const { data, error } = await supabase.from("joueurs").select("id, prenom, nom, email").in("id", unique);
  if (error) {
    v3LogError("joueurs contacts", error);
    return [];
  }
  return (data ?? []).map((j) => ({
    id: j.id as string,
    prenom: (j.prenom as string) ?? "",
    nom: (j.nom as string) ?? "",
    email: ((j.email as string) ?? "").trim() || null,
  }));
}

async function listAuthUsersByEmail(): Promise<{ byEmail: Map<string, string>; error: string | null }> {
  const byEmail = new Map<string, string>();
  const admin = createSupabaseAdminClient();
  if (!admin) {
    v3LogError(
      "auth users",
      "Client admin indisponible (SUPABASE_SERVICE_ROLE_KEY manquant). Impossible de lister les comptes auth par email."
    );
    const supabase = await getSupabaseServerDataClient();
    const { data, error } = await supabase.from("profiles").select("id, email");
    if (error) {
      v3LogError("profiles email fallback", error);
      return {
        byEmail,
        error:
          "Comptes auth introuvables : le rôle service (SUPABASE_SERVICE_ROLE_KEY) est requis pour résoudre les emails, et la lecture de profiles a échoué.",
      };
    }
    for (const row of data ?? []) {
      const email = String(row.email ?? "")
        .trim()
        .toLowerCase();
      if (email && row.id) byEmail.set(email, row.id as string);
    }
    if (!byEmail.size) {
      return {
        byEmail,
        error:
          "Comptes auth introuvables sans SUPABASE_SERVICE_ROLE_KEY. Aucun joueur ne peut être notifié.",
      };
    }
    return {
      byEmail,
      error:
        "Résolution des comptes via profiles.email (service role absent). Vérifie SUPABASE_SERVICE_ROLE_KEY pour lire auth.users.",
    };
  }

  const perPage = 1000;
  let page = 1;
  for (;;) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) {
      v3LogError("auth.admin.listUsers", error);
      return { byEmail, error: `Liste des comptes auth impossible : ${error.message}` };
    }
    const users = data?.users ?? [];
    for (const user of users) {
      const email = user.email?.trim().toLowerCase();
      if (email) byEmail.set(email, user.id);
    }
    if (users.length < perPage) break;
    page += 1;
    if (page > 50) break;
  }
  return { byEmail, error: null };
}

export async function resolveJoueursPourNotification(joueurIds: string[]): Promise<{
  destinataires: { joueur: JoueurContact; userId: string }[];
  sansCompte: string[];
  error: string | null;
}> {
  const contacts = await loadJoueurContacts(joueurIds);
  const { byEmail, error } = await listAuthUsersByEmail();
  const destinataires: { joueur: JoueurContact; userId: string }[] = [];
  const sansCompte: string[] = [];
  const seenUsers = new Set<string>();

  for (const joueur of contacts) {
    const nom = v3NomComplet(joueur.prenom, joueur.nom);
    const email = joueur.email?.toLowerCase() ?? "";
    const userId = email ? byEmail.get(email) : undefined;
    if (!userId) {
      sansCompte.push(nom);
      continue;
    }
    if (seenUsers.has(userId)) continue;
    seenUsers.add(userId);
    destinataires.push({ joueur, userId });
  }

  const missing = joueurIds.filter((id) => !contacts.some((c) => c.id === id));
  if (missing.length) {
    v3LogError("joueurs introuvables pour notification", missing.join(", "));
  }

  return { destinataires, sansCompte, error };
}

async function insertNotifications(
  rows: {
    user_id: string;
    type: V3NotificationType;
    titre: string;
    corps: string | null;
    seance_id: string | null;
    programme_id: string | null;
    envoye_par: string;
  }[]
): Promise<string | null> {
  if (!rows.length) return null;
  const supabase = await getSupabaseServerDataClient();
  const { error } = await supabase.from("app_notifications").insert(rows);
  if (!error) return null;
  v3LogError("app_notifications insert", error);
  if (isMissingColumn(error.message)) {
    const slim = rows.map(({ user_id, type, titre, corps, seance_id }) => ({
      user_id,
      type,
      titre,
      corps,
      seance_id,
    }));
    const retry = await supabase.from("app_notifications").insert(slim);
    if (retry.error) {
      v3LogError("app_notifications insert fallback", retry.error);
      return retry.error.message;
    }
    return "Notifications envoyées, mais applique supabase/migrations/066_app_notifications_lecture.sql (colonnes lu_at / envoye_par / programme_id).";
  }
  return error.message;
}

export async function notifyJoueurs(params: {
  joueurIds: string[];
  type: V3NotificationType;
  titre: string;
  corps: string;
  seanceId?: string | null;
  programmeId?: string | null;
  envoyePar: string;
  seanceIdByJoueur?: Map<string, string>;
}): Promise<V3NotifyResult> {
  const resolved = await resolveJoueursPourNotification(params.joueurIds);
  if (!resolved.destinataires.length) {
    return {
      sent: 0,
      sansCompte: resolved.sansCompte,
      error: resolved.error,
    };
  }

  const insertError = await insertNotifications(
    resolved.destinataires.map(({ joueur, userId }) => ({
      user_id: userId,
      type: params.type,
      titre: params.titre,
      corps: params.corps,
      seance_id: params.seanceIdByJoueur?.get(joueur.id) ?? params.seanceId ?? null,
      programme_id: params.programmeId ?? null,
      envoye_par: params.envoyePar,
    }))
  );

  return {
    sent: insertError ? 0 : resolved.destinataires.length,
    sansCompte: resolved.sansCompte,
    error: insertError ?? resolved.error,
  };
}

export async function listJoueurIdsProgramme(programmeId: string): Promise<{
  joueurIds: string[];
  firstSeanceByJoueur: Map<string, string>;
  seanceIds: string[];
}> {
  const supabase = await getSupabaseServerDataClient();
  const { data: seances, error } = await supabase
    .from("app_seances")
    .select("id")
    .eq("programme_id", programmeId)
    .eq("annulee", false);
  if (error) {
    v3LogError("listJoueurIdsProgramme app_seances", error);
    return { joueurIds: [], firstSeanceByJoueur: new Map(), seanceIds: [] };
  }
  const seanceIds = (seances ?? []).map((s) => s.id as string);
  if (!seanceIds.length) return { joueurIds: [], firstSeanceByJoueur: new Map(), seanceIds };
  const { data: liens, error: lienError } = await supabase
    .from("app_seance_joueurs")
    .select("seance_id, joueur_id")
    .in("seance_id", seanceIds);
  if (lienError) v3LogError("listJoueurIdsProgramme app_seance_joueurs", lienError);
  const firstSeanceByJoueur = new Map<string, string>();
  for (const lien of liens ?? []) {
    const joueurId = lien.joueur_id as string;
    if (!firstSeanceByJoueur.has(joueurId)) firstSeanceByJoueur.set(joueurId, lien.seance_id as string);
  }
  return {
    joueurIds: [...firstSeanceByJoueur.keys()],
    firstSeanceByJoueur,
    seanceIds,
  };
}

export async function listMesNotifications(userId: string): Promise<{
  notifications: V3Notification[];
  error: string | null;
}> {
  const supabase = await getSupabaseServerDataClient();
  const result = await selectNotifications(supabase, (q) =>
    (q as unknown as { eq: Function; order: Function; limit: Function })
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(80)
  );
  return { notifications: result.rows.map(mapNotification), error: result.error };
}

export async function marquerNotificationLue(userId: string, notificationId: string): Promise<{
  notification: V3Notification | null;
  error: string | null;
}> {
  const supabase = await getSupabaseServerDataClient();
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("app_notifications")
    .update({ lu: true, lu_at: now })
    .eq("id", notificationId)
    .eq("user_id", userId)
    .select(NOTIF_SELECT)
    .maybeSingle();
  if (!error && data) return { notification: mapNotification(data as NotifRow), error: null };
  if (error) v3LogError("marquerNotificationLue", error);
  if (error && isMissingColumn(error.message)) {
    const fallback = await supabase
      .from("app_notifications")
      .update({ lu: true })
      .eq("id", notificationId)
      .eq("user_id", userId)
      .select(NOTIF_SELECT_FALLBACK)
      .maybeSingle();
    if (fallback.error) {
      v3LogError("marquerNotificationLue fallback", fallback.error);
      return { notification: null, error: fallback.error.message };
    }
    return {
      notification: fallback.data ? mapNotification(fallback.data as NotifRow) : null,
      error: "Lecture enregistrée sans lu_at. Applique supabase/migrations/066_app_notifications_lecture.sql.",
    };
  }
  return { notification: null, error: error?.message ?? "Notification introuvable." };
}

function emptyStats(error: string | null = null): V3LectureStats {
  return { lus: 0, total: 0, joueurs: [], error };
}

function latestPerUser(rows: V3Notification[]): Map<string, V3Notification> {
  const map = new Map<string, V3Notification>();
  const sorted = [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const row of sorted) {
    if (!map.has(row.userId)) map.set(row.userId, row);
  }
  return map;
}

async function statsPourJoueurs(
  joueurIds: string[],
  notifications: V3Notification[]
): Promise<V3LectureStats> {
  const contacts = await loadJoueurContacts(joueurIds);
  const { byEmail, error } = await listAuthUsersByEmail();
  const latest = latestPerUser(notifications);
  const joueurs: V3JoueurLecture[] = contacts.map((j) => {
    const email = j.email?.toLowerCase() ?? "";
    const userId = email ? byEmail.get(email) ?? null : null;
    const notif = userId ? latest.get(userId) : undefined;
    return {
      joueurId: j.id,
      prenom: j.prenom,
      nom: j.nom,
      userId,
      lu: Boolean(notif?.lu),
      luAt: notif?.luAt ?? null,
      sansCompte: !userId,
    };
  });
  const notified = joueurs.filter((j) => !j.sansCompte);
  return {
    lus: notified.filter((j) => j.lu).length,
    total: notified.length,
    joueurs,
    error,
  };
}

export async function loadLectureProgramme(programmeId: string): Promise<V3LectureProgramme> {
  const empty: V3LectureProgramme = {
    semaine: emptyStats(),
    seances: {},
    error: null,
  };
  const supabase = await getSupabaseServerDataClient();
  const { joueurIds, seanceIds } = await listJoueurIdsProgramme(programmeId);

  const byProgramme = await selectNotifications(supabase, (q) =>
    (q as unknown as { eq: Function }).eq("programme_id", programmeId)
  );
  let rows = byProgramme.rows.map(mapNotification);
  if (byProgramme.error && seanceIds.length) {
    const bySeance = await selectNotifications(supabase, (q) =>
      (q as unknown as { in: Function }).in("seance_id", seanceIds)
    );
    if (bySeance.error) {
      return { ...empty, error: bySeance.error, semaine: emptyStats(bySeance.error) };
    }
    rows = bySeance.rows.map(mapNotification);
  } else if (byProgramme.error) {
    return { ...empty, error: byProgramme.error, semaine: emptyStats(byProgramme.error) };
  }

  const publication = rows.filter((n) => n.type === "publication");
  const semaine = await statsPourJoueurs(joueurIds, publication.length ? publication : rows);

  const { data: liens, error: lienError } = seanceIds.length
    ? await supabase.from("app_seance_joueurs").select("seance_id, joueur_id").in("seance_id", seanceIds)
    : { data: [] as { seance_id: string; joueur_id: string }[], error: null };
  if (lienError) v3LogError("loadLectureProgramme liens", lienError);

  const joueursBySeance = new Map<string, string[]>();
  for (const lien of liens ?? []) {
    const list = joueursBySeance.get(lien.seance_id as string) ?? [];
    list.push(lien.joueur_id as string);
    joueursBySeance.set(lien.seance_id as string, list);
  }

  const seances: Record<string, V3LectureStats> = {};
  for (const seanceId of seanceIds) {
    const ids = joueursBySeance.get(seanceId) ?? [];
    const seanceNotifs = rows.filter((n) => n.seanceId === seanceId && n.type !== "publication");
    const source = seanceNotifs.length
      ? seanceNotifs
      : publication.filter((n) => ids.length === 0 || true);
    seances[seanceId] = await statsPourJoueurs(ids, source.length ? source : publication);
  }

  return { semaine, seances, error: byProgramme.error };
}

export async function relancerNonLus(params: {
  envoyePar: string;
  cible: "semaine" | "seance";
  programmeId: string;
  seanceId?: string | null;
}): Promise<V3NotifyResult> {
  const lecture = await loadLectureProgramme(params.programmeId);
  const stats =
    params.cible === "seance" && params.seanceId
      ? lecture.seances[params.seanceId] ?? emptyStats(lecture.error)
      : lecture.semaine;

  const nonLus = stats.joueurs.filter((j) => !j.sansCompte && !j.lu);
  if (!nonLus.length) {
    return { sent: 0, sansCompte: [], error: "Aucun joueur non lu à relancer." };
  }

  const type: V3NotificationType = params.cible === "semaine" ? "publication" : "changement";
  const titre = params.cible === "semaine" ? "Rappel : programme à consulter" : "Rappel : séance à consulter";
  const corps =
    params.cible === "semaine"
      ? "Merci de confirmer la lecture du programme de la semaine."
      : "Merci de confirmer la lecture de cette séance.";

  return notifyJoueurs({
    joueurIds: nonLus.map((j) => j.joueurId),
    type,
    titre,
    corps,
    seanceId: params.cible === "seance" ? params.seanceId ?? null : null,
    programmeId: params.programmeId,
    envoyePar: params.envoyePar,
  });
}
