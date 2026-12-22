"use server";

import { revalidatePath } from "next/cache";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { addDaysISO, rangesOverlap, seanceRange } from "./creneau";
import { v3DureeMinutes, v3HeureInput, v3WeekDates, v3WeekTitle } from "./format";
import {
  V3_INFRA,
  V3_LIEU_SOINS,
  v3AxeEstKine,
  v3AxeEstPhysique,
  v3AxeEstTennis,
  v3EstCourtTennis,
  v3EstLieuPhysique,
  v3NomLieu,
} from "./lieux";
import { v3LogError } from "./log";
import {
  describeAnnulation,
  describeChangement,
  listJoueurIdsProgramme,
  loadSeanceSnap,
  notifyJoueurs,
} from "./notifications.server";
import { v3AvertissementSansCompte } from "./notifications-types";
import { listTerrainsLibresPourCreneau } from "./occupancy.server";
import { resolveV3JoueurId } from "./identite.server";
import { loadCatalogueCoachs, loadCatalogueJoueurs } from "./catalogue.server";
import { loadSemaineProgramme } from "./programme.server";
import type { V3ProgrammeLoad } from "./programme-types";
import { v3CanEditProgramme, v3CanSeeProgramme, v3IsConsultation } from "./roles";
import { v3Peut, v3Perimetre } from "./acces.server";
import { v3RoleFromSession } from "./roles.server";
import { V3_MAX_JOUEURS_TERRAIN } from "./coach-scope";
import { V3_MSG_COACH_NON_LIE, v3CoachScope, v3VerifierSeancePropre } from "./coach-scope.server";

export type V3ActionResult = {
  ok: boolean;
  error: string | null;
  warnings: string[];
  id?: string | null;
};

export type V3ConflitsSeance = {
  court: string | null;
  joueurs: string | null;
  busyJoueurIds: string[];
  error: string | null;
};

export type V3SeanceInput = {
  id?: string;
  weekDate: string;
  dateSeance: string;
  heureDebut: string;
  heureFin?: string;
  dureeMinutes: number;
  axeId: string;
  axe2Id: string | null;
  joueurIds: string[];
  coachId: string | null;
  /** 2ᵉ coach (optionnel). Non fourni = inchangé. */
  coach2Id?: string | null;
  terrainId: string | null;
  lieu: string | null;
  note: string | null;
  notifier?: boolean;
};

export type V3TerrainLibre = { id: string; nom: string };

function fail(error: string, warnings: string[] = []): V3ActionResult {
  return { ok: false, error, warnings };
}

/** Séance générée par la planification d'un stage : se gère depuis la fiche du stage (source unique). */
async function estSeanceStage(seanceId: string | null | undefined): Promise<boolean> {
  if (!seanceId) return false;
  const supabase = await getSupabaseServerDataClient();
  const { data } = await supabase.from("app_seances").select("stage_planif").eq("id", seanceId).maybeSingle();
  return Boolean(data?.stage_planif);
}

const MSG_STAGE = "Séance générée par un stage : modifiez-la depuis Stages → fiche du stage → Planification.";

function messageConflit(message: string): string {
  return message.includes("CONFLIT_TERRAIN")
    ? `Terrain déjà réservé : ${message.replace(/^.*CONFLIT_TERRAIN:\s*/, "")}. Choisis un autre court ou un autre horaire.`
    : message;
}

function appendNotifyWarnings(
  warnings: string[],
  result: { sansCompte: string[]; error: string | null; sent: number }
) {
  const sans = v3AvertissementSansCompte(result.sansCompte);
  if (sans) warnings.push(sans);
  if (result.error) {
    v3LogError("notifyJoueurs", result.error);
    warnings.push(result.error);
  } else if (result.sent === 0 && !sans) {
    warnings.push("Aucun joueur avec compte n’a pu être notifié.");
  }
}

function revalidateV3() {
  revalidatePath("/v3/programme");
  revalidatePath("/v3/aujourdhui");
  revalidatePath("/v3/semaine");
  revalidatePath("/v3/terrains");
  revalidatePath("/v3/notifications");
}

async function requireStaff() {
  const user = await getAuthUserFromServer();
  if (!user) return { user: null, error: "Non authentifié." };
  if (!(await v3Peut("programme", "ajouter")) && !(await v3Peut("programme", "modifier"))) {
    return { user: null, error: "Action non autorisée pour ce compte." };
  }
  return { user, error: null };
}

async function findWeekProgramme(dateDebut: string, dateFin: string) {
  const supabase = await getSupabaseServerDataClient();
  const { data, error } = await supabase
    .from("app_programmes")
    .select("id, statut, titre")
    .eq("date_debut", dateDebut)
    .eq("date_fin", dateFin)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) v3LogError("findWeekProgramme", error);
  return data as { id: string; statut: string; titre: string } | null;
}

async function ensureWeekProgramme(weekDate: string, userId: string) {
  const days = v3WeekDates(weekDate);
  const dateDebut = days[0]!;
  const dateFin = days[6]!;
  const existing = await findWeekProgramme(dateDebut, dateFin);
  if (existing) return existing;

  const supabase = await getSupabaseServerDataClient();
  const { data, error } = await supabase
    .from("app_programmes")
    .insert({
      date_debut: dateDebut,
      date_fin: dateFin,
      titre: v3WeekTitle(weekDate),
      cree_par: userId,
      statut: "brouillon",
    })
    .select("id, statut, titre")
    .single();
  if (error || !data) {
    v3LogError("ensureWeekProgramme", error ?? "insert vide");
    throw new Error(error?.message ?? "Création du programme impossible.");
  }
  return data as { id: string; statut: string; titre: string };
}

export async function listTerrainsLibresAction(params: {
  dateSeance: string;
  heureDebut: string;
  dureeMinutes: number;
  excludeSeanceId?: string | null;
}): Promise<{ terrains: V3TerrainLibre[]; busyIds: string[]; error: string | null }> {
  const result = await listTerrainsLibresPourCreneau(params);
  if (result.error) v3LogError("listTerrainsLibresAction", result.error);
  return {
    terrains: result.terrains.filter((t) => v3EstCourtTennis(t.id)).map((t) => ({ id: t.id, nom: t.nom })),
    busyIds: result.busyIds,
    error: result.error,
  };
}

const CAPACITE_FITNESS = 10;

/** Salle fitness : plusieurs séances simultanées autorisées tant que le total reste ≤ 10 personnes. */
async function conflitCapaciteFitness(
  input: Pick<V3SeanceInput, "dateSeance" | "heureDebut" | "dureeMinutes" | "joueurIds">,
  excludeId?: string | null
): Promise<string | null> {
  const supabase = await getSupabaseServerDataClient();
  const { data: seances, error } = await supabase
    .from("app_seances")
    .select("id, heure_debut, duree_minutes")
    .eq("date_seance", input.dateSeance)
    .eq("terrain_id", V3_INFRA.SALLE_FITNESS)
    .eq("annulee", false);
  if (error) {
    v3LogError("conflitCapaciteFitness", error);
    return null;
  }
  const autres = (seances ?? []).filter((s) => s.id !== excludeId);
  if (!autres.length) return null;
  const { data: liens } = await supabase
    .from("app_seance_joueurs")
    .select("seance_id")
    .in("seance_id", autres.map((s) => s.id as string));
  const nbParSeance = new Map<string, number>();
  for (const l of liens ?? []) nbParSeance.set(l.seance_id as string, (nbParSeance.get(l.seance_id as string) ?? 0) + 1);

  const moi = seanceRange(input.dateSeance, input.heureDebut, input.dureeMinutes);
  const plages = autres.map((s) => ({
    ...seanceRange(input.dateSeance, String(s.heure_debut), Number(s.duree_minutes ?? 60)),
    n: Math.max(1, nbParSeance.get(s.id as string) ?? 0),
  }));
  const instants = [moi.debut.getTime(), ...plages.map((p) => p.debut.getTime())].filter(
    (t) => t >= moi.debut.getTime() && t < moi.fin.getTime()
  );
  let pic = 0;
  for (const t of instants) {
    const n =
      Math.max(1, input.joueurIds.length) +
      plages.filter((p) => p.debut.getTime() <= t && t < p.fin.getTime()).reduce((sum, p) => sum + p.n, 0);
    pic = Math.max(pic, n);
  }
  return pic > CAPACITE_FITNESS
    ? `Salle fitness complète : ${pic} personnes sur ce créneau (max ${CAPACITE_FITNESS}).`
    : null;
}

async function collectConflits(
  input: Pick<V3SeanceInput, "dateSeance" | "heureDebut" | "dureeMinutes" | "terrainId" | "joueurIds">,
  excludeId?: string | null
): Promise<V3ConflitsSeance> {
  const supabase = await getSupabaseServerDataClient();
  const { debut, fin } = seanceRange(input.dateSeance, input.heureDebut, input.dureeMinutes);
  let court: string | null = null;
  let joueurs: string | null = null;
  const busyJoueurIds: string[] = [];

  if (input.terrainId === V3_INFRA.SALLE_FITNESS) {
    court = await conflitCapaciteFitness(input, excludeId);
  } else if (input.terrainId) {
    const free = await listTerrainsLibresAction({
      dateSeance: input.dateSeance,
      heureDebut: input.heureDebut,
      dureeMinutes: input.dureeMinutes,
      excludeSeanceId: excludeId,
    });
    if (free.busyIds.includes(input.terrainId)) {
      court = "Ce court est déjà occupé sur ce créneau.";
    }
  }

  if (input.joueurIds.length) {
    const { data: seances, error: seanceError } = await supabase
      .from("app_seances")
      .select("id, heure_debut, duree_minutes, annulee")
      .eq("date_seance", input.dateSeance)
      .eq("annulee", false);
    if (seanceError) v3LogError("collectConflits app_seances", seanceError);
    const others = (seances ?? []).filter((s) => s.id !== excludeId);
    const ids = others.map((s) => s.id as string);
    if (ids.length) {
      const { data: liens, error: lienError } = await supabase
        .from("app_seance_joueurs")
        .select("seance_id, joueur_id")
        .in("seance_id", ids);
      if (lienError) v3LogError("collectConflits app_seance_joueurs", lienError);
      const busyPlayers = new Set<string>();
      for (const lien of liens ?? []) {
        const seance = others.find((s) => s.id === lien.seance_id);
        if (!seance) continue;
        const range = seanceRange(
          input.dateSeance,
          String(seance.heure_debut),
          Number(seance.duree_minutes ?? 60)
        );
        if (rangesOverlap(debut, fin, range.debut, range.fin)) {
          busyPlayers.add(lien.joueur_id as string);
        }
      }
      for (const id of input.joueurIds) {
        if (busyPlayers.has(id)) busyJoueurIds.push(id);
      }
      if (busyJoueurIds.length) {
        joueurs = "Au moins un joueur a déjà une séance sur ce créneau.";
      }
    }
  }

  return { court, joueurs, busyJoueurIds, error: null };
}

async function collectWarnings(input: V3SeanceInput, excludeId?: string | null): Promise<string[]> {
  const conflits = await collectConflits(input, excludeId);
  const warnings: string[] = [];
  if (conflits.court) warnings.push(`Conflit terrain : ${conflits.court}`);
  if (conflits.joueurs) warnings.push(`Conflit joueur : ${conflits.joueurs}`);
  return warnings;
}

export async function checkConflitsSeanceAction(params: {
  dateSeance: string;
  heureDebut: string;
  dureeMinutes: number;
  terrainId: string | null;
  joueurIds: string[];
  excludeSeanceId?: string | null;
}): Promise<V3ConflitsSeance> {
  const auth = await requireStaff();
  if (!auth.user) {
    return { court: null, joueurs: null, busyJoueurIds: [], error: auth.error ?? "Accès refusé." };
  }
  if (!params.dateSeance || !params.heureDebut || params.dureeMinutes <= 0) {
    return { court: null, joueurs: null, busyJoueurIds: [], error: null };
  }
  try {
    return await collectConflits(
      {
        dateSeance: params.dateSeance,
        heureDebut: v3HeureInput(params.heureDebut),
        dureeMinutes: params.dureeMinutes,
        terrainId: params.terrainId,
        joueurIds: params.joueurIds,
      },
      params.excludeSeanceId ?? null
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Conflits indisponibles.";
    v3LogError("checkConflitsSeanceAction", message);
    return { court: null, joueurs: null, busyJoueurIds: [], error: message };
  }
}

export async function chargerSemaineProgrammeAction(date: string): Promise<V3ProgrammeLoad> {
  const user = await getAuthUserFromServer();
  const role = await v3RoleFromSession(user);
  const empty: V3ProgrammeLoad = {
    ready: false,
    error: "Accès refusé.",
    axes: [],
    seances: [],
    programme: null,
    joueurs: [],
    coachs: [],
    groupesRecents: [],
  };
  if (!user) return empty;
  if (!(await v3Peut("programme", "voir"))) return empty;
  if ((await v3Perimetre("programme")) === "perso") {
    const joueurId = await resolveV3JoueurId(user);
    return loadSemaineProgramme({ date, joueurId, staff: false });
  }
  const canEdit = (await v3Peut("programme", "ajouter")) || (await v3Peut("programme", "modifier"));
  const load = await loadSemaineProgramme({
    date,
    joueurId: null,
    staff: canEdit,
    lecteur: !canEdit || v3IsConsultation(role),
  });
  if (canEdit) {
    const [joueurs, coachs] = await Promise.all([loadCatalogueJoueurs(), loadCatalogueCoachs()]);
    load.joueurs = joueurs.length ? joueurs : load.joueurs;
    load.coachs = coachs.length ? coachs : load.coachs;
  }
  return load;
}

async function replaceJoueurs(seanceId: string, joueurIds: string[]) {
  const supabase = await getSupabaseServerDataClient();
  const { error: delError } = await supabase.from("app_seance_joueurs").delete().eq("seance_id", seanceId);
  if (delError) {
    v3LogError("app_seance_joueurs delete", delError);
    throw new Error(delError.message);
  }
  const unique = [...new Set(joueurIds.filter(Boolean))];
  if (!unique.length) return;
  const { error } = await supabase
    .from("app_seance_joueurs")
    .insert(unique.map((joueur_id) => ({ seance_id: seanceId, joueur_id })));
  if (error) {
    v3LogError("app_seance_joueurs insert", error);
    throw new Error(error.message);
  }
}

export async function saveSeanceAction(input: V3SeanceInput): Promise<V3ActionResult> {
  const auth = await requireStaff();
  if (!auth.user) return fail(auth.error ?? "Accès refusé.");
  if (!input.dateSeance || !input.heureDebut || !input.axeId) {
    return fail("Date, heure et axe sont obligatoires.");
  }
  const heureDebut = v3HeureInput(input.heureDebut);
  const heureFin = input.heureFin ? v3HeureInput(input.heureFin) : null;
  const dureeFromFin = heureFin ? v3DureeMinutes(heureDebut, heureFin) : null;
  if (heureFin && dureeFromFin == null) {
    return fail("L’heure de fin doit être après l’heure de début.");
  }
  const dureeMinutes = dureeFromFin ?? input.dureeMinutes;
  if (!Number.isFinite(dureeMinutes) || dureeMinutes <= 0) {
    return fail("L’heure de fin doit être après l’heure de début.");
  }
  if (dureeMinutes > 480) return fail("La séance ne peut pas dépasser 8 heures.");
  input.heureDebut = heureDebut;
  input.dureeMinutes = dureeMinutes;
  if (!input.joueurIds.length) return fail("Choisis au moins un joueur.");
  if (await estSeanceStage(input.id)) return fail(MSG_STAGE);

  // Coach : ne modifie que ses séances ; son nom est reporté automatiquement sur celles qu'il crée.
  const scope = await v3CoachScope();
  if (scope.restreintModif) {
    if (!scope.coachId) return fail(V3_MSG_COACH_NON_LIE);
    if (input.id) {
      const refus = await v3VerifierSeancePropre(input.id, "modifier");
      if (refus) return fail(refus);
    }
    if (input.coachId !== scope.coachId && input.coach2Id !== scope.coachId) input.coachId = scope.coachId;
  }

  const supabase = await getSupabaseServerDataClient();
  const { data: axe, error: axeError } = await supabase
    .from("app_axes")
    .select("id, lieu_requis, cle, nom")
    .eq("id", input.axeId)
    .maybeSingle();
  if (axeError) v3LogError("app_axes axe", axeError);
  if (!axe) return fail("Axe introuvable.");
  let tennis = v3AxeEstTennis(axe.cle as string, Boolean(axe.lieu_requis));
  let physique = v3AxeEstPhysique(axe.cle as string, axe.nom as string);
  let kine = v3AxeEstKine(axe.cle as string, axe.nom as string);
  if (input.axe2Id) {
    const { data: axe2, error: axe2Error } = await supabase
      .from("app_axes")
      .select("id, lieu_requis, cle, nom")
      .eq("id", input.axe2Id)
      .maybeSingle();
    if (axe2Error) v3LogError("app_axes axe2", axe2Error);
    tennis = tennis || v3AxeEstTennis(axe2?.cle as string, Boolean(axe2?.lieu_requis));
    physique = physique || v3AxeEstPhysique(axe2?.cle as string, axe2?.nom as string);
    kine = kine || v3AxeEstKine(axe2?.cle as string, axe2?.nom as string);
  }
  if (tennis && !v3EstCourtTennis(input.terrainId)) {
    return fail("Choisis un court Tennis V3 (1 à 5).");
  }
  if (scope.restreintModif && tennis && input.joueurIds.length > V3_MAX_JOUEURS_TERRAIN) {
    return fail(`Maximum ${V3_MAX_JOUEURS_TERRAIN} joueurs par terrain : répartissez les joueurs sur plusieurs terrains.`);
  }
  if (!tennis && physique && !v3EstLieuPhysique(input.terrainId) && !input.lieu?.trim()) {
    return fail("Choisis Salle fitness, Physique extérieur CNE, ou Autre activité.");
  }
  if (!tennis && !physique && kine && !input.lieu?.trim()) {
    input.lieu = V3_LIEU_SOINS;
  }

  const days = v3WeekDates(input.weekDate);
  if (input.dateSeance < days[0]! || input.dateSeance > days[6]!) {
    return fail("La date doit appartenir à la semaine affichée.");
  }

  const warnings = await collectWarnings(input, input.id ?? null);
  const conflitCourt = warnings.find((w) => w.startsWith("Conflit terrain"));
  if (conflitCourt && input.terrainId !== V3_INFRA.SALLE_FITNESS) {
    return fail(`${conflitCourt.replace("Conflit terrain : ", "")} Double réservation impossible : choisis un autre court ou un autre horaire.`);
  }
  const before = input.id ? await loadSeanceSnap(input.id) : null;

  try {
    const programme = await ensureWeekProgramme(input.weekDate, auth.user.id);
    const payload = {
      programme_id: programme.id,
      date_seance: input.dateSeance,
      heure_debut: input.heureDebut.length === 5 ? `${input.heureDebut}:00` : input.heureDebut,
      duree_minutes: input.dureeMinutes || 60,
      axe_id: input.axeId,
      axe2_id: input.axe2Id || null,
      terrain_id: tennis
        ? input.terrainId
        : physique && v3EstLieuPhysique(input.terrainId)
          ? input.terrainId
          : null,
      lieu: tennis
        ? input.lieu?.trim() || null
        : physique && v3EstLieuPhysique(input.terrainId)
          ? v3NomLieu(input.terrainId)
          : input.lieu?.trim() || (kine ? V3_LIEU_SOINS : null),
      coach_id: input.coachId || null,
      ...(input.coach2Id !== undefined
        ? { coach2_id: input.coach2Id && input.coach2Id !== input.coachId ? input.coach2Id : null }
        : {}),
      note: input.note?.trim() || null,
      updated_at: new Date().toISOString(),
    };

    let seanceId = input.id ?? null;
    if (seanceId) {
      const { error } = await supabase
        .from("app_seances")
        .update({
          ...payload,
          modifiee: programme.statut === "publie",
        })
        .eq("id", seanceId);
      if (error) {
        v3LogError("saveSeanceAction update", error);
        return fail(messageConflit(error.message), warnings);
      }
    } else {
      const { data, error } = await supabase.from("app_seances").insert(payload).select("id").single();
      if (error || !data) {
        v3LogError("saveSeanceAction insert", error ?? "insert vide");
        return fail(messageConflit(error?.message ?? "Enregistrement impossible."), warnings);
      }
      seanceId = data.id as string;
    }

    await replaceJoueurs(seanceId, input.joueurIds);

    const notifier = input.notifier !== false;
    if (programme.statut === "publie" && notifier) {
      const after = await loadSeanceSnap(seanceId);
      if (!after) {
        v3LogError("saveSeanceAction notify", "séance introuvable après enregistrement");
        warnings.push("Séance enregistrée, notification impossible (séance introuvable).");
      } else {
        const joueurIds = [...new Set([...(before?.joueurIds ?? []), ...after.joueurIds])];
        const notify = await notifyJoueurs({
          joueurIds,
          type: "changement",
          titre: before ? "Séance modifiée" : "Nouvelle séance",
          corps: describeChangement(before, after),
          seanceId,
          programmeId: programme.id,
          envoyePar: auth.user.id,
        });
        appendNotifyWarnings(warnings, notify);
      }
    }

    if (scope.restreintModif && programme.statut !== "publie") {
      warnings.push("Séance enregistrée : elle sera visible des joueurs à la publication de la semaine par la coordination.");
    }
    revalidateV3();
    return { ok: true, error: null, warnings, id: seanceId };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Erreur d’enregistrement.", warnings);
  }
}

export async function deleteSeanceAction(
  seanceId: string,
  notifier = true
): Promise<V3ActionResult> {
  const auth = await requireStaff();
  if (!auth.user) return fail(auth.error ?? "Accès refusé.");
  if (!(await v3Peut("programme", "supprimer"))) return fail("Suppression non autorisée pour ce compte.");
  const refusPropre = await v3VerifierSeancePropre(seanceId, "supprimer");
  if (refusPropre) return fail(refusPropre);
  if (await estSeanceStage(seanceId)) return fail(MSG_STAGE);
  const supabase = await getSupabaseServerDataClient();
  const snap = await loadSeanceSnap(seanceId);
  const warnings: string[] = [];

  if (snap?.statut === "publie") {
    const { error } = await supabase
      .from("app_seances")
      .update({ annulee: true, updated_at: new Date().toISOString() })
      .eq("id", seanceId);
    if (error) {
      v3LogError("deleteSeanceAction annulation", error);
      return fail(error.message);
    }
    if (notifier) {
      const notify = await notifyJoueurs({
        joueurIds: snap.joueurIds,
        type: "annulation",
        titre: "Séance annulée",
        corps: describeAnnulation(snap),
        seanceId,
        programmeId: snap.programmeId,
        envoyePar: auth.user.id,
      });
      appendNotifyWarnings(warnings, notify);
    }
    revalidateV3();
    return { ok: true, error: null, warnings };
  }

  return supprimerSeanceAction(seanceId);
}

export async function supprimerSeanceAction(seanceId: string): Promise<V3ActionResult> {
  const auth = await requireStaff();
  if (!auth.user) return fail(auth.error ?? "Accès refusé.");
  if (!(await v3Peut("programme", "supprimer"))) return fail("Suppression non autorisée pour ce compte.");
  const refusPropre = await v3VerifierSeancePropre(seanceId, "supprimer");
  if (refusPropre) return fail(refusPropre);
  if (await estSeanceStage(seanceId)) return fail(MSG_STAGE);
  const supabase = await getSupabaseServerDataClient();
  const { error } = await supabase.from("app_seances").delete().eq("id", seanceId);
  if (error) {
    v3LogError("supprimerSeanceAction", error);
    return fail(error.message);
  }
  revalidateV3();
  return { ok: true, error: null, warnings: [] };
}

export async function publierSemaineAction(
  weekDate: string,
  notifier = true
): Promise<V3ActionResult> {
  const auth = await requireStaff();
  if (!auth.user) return fail(auth.error ?? "Accès refusé.");
  if ((await v3CoachScope()).restreintModif) return fail("Action réservée à l'équipe de coordination : un coach gère uniquement ses propres séances.");
  const days = v3WeekDates(weekDate);
  const programme = await findWeekProgramme(days[0]!, days[6]!);
  if (!programme) return fail("Aucune séance : ajoute d’abord une séance.");
  const supabase = await getSupabaseServerDataClient();
  const { error } = await supabase
    .from("app_programmes")
    .update({ statut: "publie", updated_at: new Date().toISOString() })
    .eq("id", programme.id);
  if (error) {
    v3LogError("publierSemaineAction", error);
    return fail(error.message);
  }

  const warnings: string[] = [];
  if (notifier) {
    const { joueurIds, firstSeanceByJoueur } = await listJoueurIdsProgramme(programme.id);
    const notify = await notifyJoueurs({
      joueurIds,
      type: "publication",
      titre: "Programme publié",
      corps: `${programme.titre || v3WeekTitle(weekDate)} est disponible.`,
      programmeId: programme.id,
      envoyePar: auth.user.id,
      seanceIdByJoueur: firstSeanceByJoueur,
    });
    appendNotifyWarnings(warnings, notify);
  }

  revalidateV3();
  return { ok: true, error: null, warnings };
}

async function copySeancesToDate(params: {
  sourceDate: string;
  targetDate: string;
  targetWeekDate: string;
  userId: string;
  ignores?: string[];
}): Promise<number> {
  const supabase = await getSupabaseServerDataClient();
  const programme = await ensureWeekProgramme(params.targetWeekDate, params.userId);
  const { data: rows, error } = await supabase
    .from("app_seances")
    .select(
      "id, heure_debut, duree_minutes, axe_id, axe2_id, terrain_id, lieu, coach_id, coach2_id, note"
    )
    .eq("date_seance", params.sourceDate)
    .eq("annulee", false)
    .or("stage_planif.is.null,stage_planif.eq.false");
  if (error) throw new Error(error.message);
  const source = rows ?? [];
  if (!source.length) return 0;

  let copied = 0;
  for (const row of source) {
    const { data: created, error: insError } = await supabase
      .from("app_seances")
      .insert({
        programme_id: programme.id,
        date_seance: params.targetDate,
        heure_debut: row.heure_debut,
        duree_minutes: row.duree_minutes,
        axe_id: row.axe_id,
        axe2_id: row.axe2_id,
        terrain_id: row.terrain_id,
        lieu: row.lieu,
        coach_id: row.coach_id,
        coach2_id: row.coach2_id,
        note: row.note,
        modifiee: false,
        annulee: false,
      })
      .select("id")
      .single();
    if (insError?.message.includes("CONFLIT_TERRAIN")) {
      params.ignores?.push(`${params.targetDate} ${String(row.heure_debut).slice(0, 5)} : court déjà réservé, séance non copiée.`);
      continue;
    }
    if (insError || !created) throw new Error(insError?.message ?? "Duplication impossible.");
    const { data: liens } = await supabase
      .from("app_seance_joueurs")
      .select("joueur_id")
      .eq("seance_id", row.id);
    if (liens?.length) {
      await replaceJoueurs(
        created.id as string,
        liens.map((l) => l.joueur_id as string)
      );
    }
    copied += 1;
  }
  return copied;
}

export async function dupliquerJourVersJoursAction(params: {
  sourceDate: string;
  targetDates: string[];
  weekDate: string;
}): Promise<V3ActionResult> {
  const auth = await requireStaff();
  if (!auth.user) return fail(auth.error ?? "Accès refusé.");
  if ((await v3CoachScope()).restreintModif) return fail("Action réservée à l'équipe de coordination : un coach gère uniquement ses propres séances.");
  const targets = [...new Set(params.targetDates.filter((d) => d && d !== params.sourceDate))];
  if (!targets.length) return fail("Choisis au moins un jour cible.");
  const ignores: string[] = [];
  try {
    let total = 0;
    for (const targetDate of targets) {
      total += await copySeancesToDate({
        sourceDate: params.sourceDate,
        targetDate,
        targetWeekDate: params.weekDate,
        userId: auth.user.id,
        ignores,
      });
    }
    if (!total) return fail("Aucune séance à dupliquer ce jour-là.");
    revalidateV3();
    return { ok: true, error: null, warnings: ignores };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Duplication impossible.");
  }
}

export async function dupliquerJourAction(params: {
  sourceDate: string;
  targetDate: string;
  weekDate: string;
}): Promise<V3ActionResult> {
  const auth = await requireStaff();
  if (!auth.user) return fail(auth.error ?? "Accès refusé.");
  if ((await v3CoachScope()).restreintModif) return fail("Action réservée à l'équipe de coordination : un coach gère uniquement ses propres séances.");
  if (params.sourceDate === params.targetDate) {
    return fail("Choisis un autre jour cible.");
  }
  const ignores: string[] = [];
  try {
    const n = await copySeancesToDate({
      sourceDate: params.sourceDate,
      targetDate: params.targetDate,
      targetWeekDate: params.weekDate,
      userId: auth.user.id,
        ignores,
    });
    if (!n) return fail("Aucune séance à dupliquer ce jour-là.");
    revalidateV3();
    return { ok: true, error: null, warnings: ignores };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Duplication impossible.");
  }
}

export async function copierSemainePrecedenteAction(weekDate: string): Promise<V3ActionResult> {
  const auth = await requireStaff();
  if (!auth.user) return fail(auth.error ?? "Accès refusé.");
  if ((await v3CoachScope()).restreintModif) return fail("Action réservée à l'équipe de coordination : un coach gère uniquement ses propres séances.");
  const prev = addDaysISO(v3WeekDates(weekDate)[0]!, -7);
  const prevDays = v3WeekDates(prev);
  const currentDays = v3WeekDates(weekDate);
  const ignores: string[] = [];
  try {
    let total = 0;
    for (let i = 0; i < 7; i++) {
      total += await copySeancesToDate({
        sourceDate: prevDays[i]!,
        targetDate: currentDays[i]!,
        targetWeekDate: weekDate,
        userId: auth.user.id,
        ignores,
      });
    }
    if (!total) return fail("La semaine précédente n’a aucune séance.");
    revalidateV3();
    return { ok: true, error: null, warnings: ignores };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Copie impossible.");
  }
}
