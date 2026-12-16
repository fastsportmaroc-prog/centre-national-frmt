import "server-only";

import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { rangesOverlap, seanceRange } from "./creneau";
import { V3_HEURES, v3CreneauAffiche, v3HeureAffiche, v3HeureInput, v3NomComplet, v3NomCourt, v3WeekDates } from "./format";
import {
  V3_COURTS_TENNIS_IDS,
  V3_KINE_COL_ID,
  V3_KINE_NOM,
  V3_LIEUX_VISIBLES,
  v3AxeEstKine,
  v3EstKinePersonne,
  v3NomLieu,
} from "./lieux";
import { v3LogError } from "./log";
import { v3HeuresOccupees } from "./terrains-ui";

export type V3Terrain = {
  id: string;
  nom: string;
  statut: string;
  surface: string | null;
};

export type V3OccupationBloc = {
  id: string;
  kind: "seance" | "reservation";
  seanceId: string | null;
  terrainId: string;
  heureDebut: string;
  dureeMinutes: number;
  couleur: string | null;
  joueursCourts: string[];
  joueursComplets: string[];
  coachNom: string | null;
  axeLabel: string | null;
  axes: { label: string; couleur: string | null }[];
  horaire: string;
  lieu: string | null;
  note: string | null;
  statut: string | null;
  modifiee: boolean;
  /** Séance d'un stage national (sinon joueurs permanents / réservation). */
  stageNom?: string | null;
};

export type V3HeatCell = {
  terrainId: string;
  date: string;
  minutes: number;
};

export type V3OccupationSemaine = {
  days: string[];
  terrains: V3Terrain[];
  cells: V3HeatCell[];
};

export type V3JourSemaine = {
  date: string;
  count: number;
  couleur: string | null;
};

export type V3OccupationItem = {
  joueursLabel: string | null;
  coachNom: string | null;
  horaire: string | null;
  couleur: string | null;
};

export type V3CreneauOccupation = {
  terrainId: string;
  heure: string;
  occupe: boolean;
  label: string | null;
  couleur: string | null;
  joueursLabel: string | null;
  coachNom: string | null;
  horaire: string | null;
  items: V3OccupationItem[];
};

export type V3OccupationJour = {
  date: string;
  terrains: V3Terrain[];
  creneaux: V3CreneauOccupation[];
  blocs: V3OccupationBloc[];
  joursSemaine: V3JourSemaine[];
  taux: number;
};

export type V3ReservationJour = {
  id: string;
  infrastructure_id: string;
  date_debut: string;
  date_fin: string;
  statut: string;
  creneau: string | null;
  notes: string | null;
};

export type V3SeanceTerrainJour = {
  id: string;
  terrain_id: string;
  heure_debut: string;
  duree_minutes: number;
  note: string | null;
  axe_id?: string | null;
  coach_id?: string | null;
  couleur?: string | null;
  joueursLabel?: string | null;
  coachNom?: string | null;
};

function mapLieuxVisibles(
  rows: { id: string; nom: string | null; statut: string | null; surface: string | null }[]
): V3Terrain[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const lieux: V3Terrain[] = [];
  for (const def of V3_LIEUX_VISIBLES) {
    const row = byId.get(def.id);
    if (!row) continue;
    lieux.push({
      id: def.id,
      nom: v3NomLieu(def.id, row.nom, row.surface) ?? def.nom,
      statut: row.statut ?? "disponible",
      surface: row.surface,
    });
  }
  const missing = V3_LIEUX_VISIBLES.filter((def) => !byId.has(def.id)).map((def) => def.nom);
  if (missing.length) {
    v3LogError("lieux V3 manquants", missing.join(", "));
  }
  return lieux;
}

function hoursCovered(debut: Date, fin: Date): string[] {
  return V3_HEURES.filter((h) => {
    const [hh, mm] = h.split(":").map(Number);
    const slot = new Date(debut);
    slot.setHours(hh ?? 0, mm ?? 0, 0, 0);
    const slotEnd = new Date(slot.getTime() + 60 * 60_000);
    return slot < fin && slotEnd > debut;
  });
}

function creneauToRange(dateIso: string, creneau: string | null): { debut: Date; fin: Date } | null {
  const day = new Date(`${dateIso}T00:00:00`);
  const start = new Date(day);
  const end = new Date(day);
  const c = (creneau ?? "").toLowerCase();
  if (c === "matin") {
    start.setHours(8, 0, 0, 0);
    end.setHours(13, 0, 0, 0);
    return { debut: start, fin: end };
  }
  if (c === "apres_midi" || c === "apres-midi") {
    start.setHours(14, 0, 0, 0);
    end.setHours(18, 0, 0, 0);
    return { debut: start, fin: end };
  }
  if (c === "journee" || c === "journée") {
    start.setHours(8, 0, 0, 0);
    end.setHours(18, 0, 0, 0);
    return { debut: start, fin: end };
  }
  return null;
}

function dayBounds(dateIso: string): { dayStart: string; dayEnd: string } {
  const dayStart = `${dateIso}T00:00:00`;
  const next = new Date(`${dateIso}T00:00:00`);
  next.setDate(next.getDate() + 1);
  const dayEnd = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}T00:00:00`;
  return { dayStart, dayEnd };
}

function resaRange(dateIso: string, resa: V3ReservationJour): { debut: Date; fin: Date } {
  let debut = new Date(resa.date_debut);
  let fin = new Date(resa.date_fin);
  const fromCreneau = creneauToRange(dateIso, resa.creneau);
  if (fromCreneau && Number.isNaN(debut.getTime())) {
    return fromCreneau;
  }
  if (fromCreneau && debut.getHours() === 0 && fin.getHours() === 0) {
    return fromCreneau;
  }
  return { debut, fin };
}

/** Clients Supabase mémorisés pour la durée d'une requête (évite de recréer session + admin à chaque lecture). */
const getOccupancyClients = cache(async (): Promise<SupabaseClient[]> => {
  const clients: SupabaseClient[] = [];
  try {
    clients.push(await getSupabaseServerDataClient());
  } catch (error) {
    v3LogError("occupancy session client", error instanceof Error ? error.message : String(error));
  }
  const admin = createSupabaseAdminClient();
  if (admin) clients.push(admin);
  return clients;
});

/** Catalogue V3 : courts 1–5 + salle fitness + physique extérieur. */
export const loadLieuxV3Actifs = cache(async (): Promise<V3Terrain[]> => {
  if (!isSupabaseConfigured()) {
    v3LogError("loadLieuxV3Actifs", "Supabase non configuré");
    return [];
  }

  const clients = await getOccupancyClients();
  for (const supabase of clients) {
    const { data, error } = await supabase
      .from("infrastructures")
      .select("id, nom, type, actif, statut, surface")
      .eq("actif", true)
      .in("id", V3_LIEUX_VISIBLES.map((l) => l.id));
    if (error) {
      v3LogError("infrastructures", error);
      continue;
    }
    const lieux = mapLieuxVisibles(
      (data ?? []).map((row) => ({
        id: row.id as string,
        nom: (row.nom as string) ?? null,
        statut: (row.statut as string) ?? null,
        surface: (row.surface as string) ?? null,
      }))
    );
    if (lieux.length) return lieux;
  }

  v3LogError("loadLieuxV3Actifs", "aucun lieu V3 lu depuis infrastructures");
  return [];
});

/** Courts Tennis V3 — même source que /v3/terrains, filtrée. */
export async function loadTerrainsActifs(): Promise<V3Terrain[]> {
  const lieux = await loadLieuxV3Actifs();
  return lieux.filter((t) => V3_COURTS_TENNIS_IDS.includes(t.id));
}

/** Mêmes réservations back-office que /v3/terrains. */
export const loadReservationsJour = cache(async (dateIso: string): Promise<V3ReservationJour[]> => {
  if (!isSupabaseConfigured()) return [];
  const { dayStart, dayEnd } = dayBounds(dateIso);
  const clients = await getOccupancyClients();

  for (const supabase of clients) {
    const withCreneau = await supabase
      .from("reservations_infrastructure")
      .select("id, infrastructure_id, date_debut, date_fin, statut, creneau, notes")
      .neq("statut", "annulee")
      .lt("date_debut", dayEnd)
      .gt("date_fin", dayStart);

    const result = withCreneau.error
      ? await supabase
          .from("reservations_infrastructure")
          .select("id, infrastructure_id, date_debut, date_fin, statut, notes")
          .neq("statut", "annulee")
          .lt("date_debut", dayEnd)
          .gt("date_fin", dayStart)
      : withCreneau;

    if (result.error) {
      v3LogError("reservations_infrastructure", result.error);
      continue;
    }

    return (result.data ?? []).map((row) => ({
      id: row.id as string,
      infrastructure_id: row.infrastructure_id as string,
      date_debut: String(row.date_debut),
      date_fin: String(row.date_fin),
      statut: String(row.statut ?? ""),
      creneau: "creneau" in row ? ((row as { creneau?: string | null }).creneau ?? null) : null,
      notes: (row.notes as string) ?? null,
    }));
  }

  return [];
});

async function loadTennisAxeIds(): Promise<Set<string>> {
  const clients = await getOccupancyClients();
  for (const supabase of clients) {
    const { data, error } = await supabase.from("app_axes").select("id, cle, nom, lieu_requis");
    if (error) {
      v3LogError("app_axes tennis", error);
      continue;
    }
    const ids = new Set<string>();
    for (const axe of data ?? []) {
      const cle = String(axe.cle ?? "").toLowerCase();
      const nom = String(axe.nom ?? "").toLowerCase();
      if (axe.lieu_requis || cle === "tennis" || nom.includes("tennis")) {
        ids.add(axe.id as string);
      }
    }
    return ids;
  }
  return new Set();
}

/** Séances non annulées avec un lieu, pour un jour (occupation V3). */
export async function loadSeancesLieuJour(
  dateIso: string,
  excludeSeanceId?: string | null
): Promise<V3SeanceTerrainJour[]> {
  if (!isSupabaseConfigured()) return [];
  const clients = await getOccupancyClients();

  for (const supabase of clients) {
    const { data, error } = await supabase
      .from("app_seances")
      .select("id, terrain_id, heure_debut, duree_minutes, annulee, note, axe_id, coach_id, coach2_id")
      .eq("date_seance", dateIso)
      .eq("annulee", false)
      .not("terrain_id", "is", null);

    if (error) {
      v3LogError("app_seances lieu jour", error);
      continue;
    }

    const rows = (data ?? []).filter((row) => !(excludeSeanceId && row.id === excludeSeanceId));
    const seanceIds = rows.map((row) => row.id as string);
    const [{ data: axes, error: axeError }, { data: coachs, error: coachError }, { data: liens, error: lienError }] =
      await Promise.all([
        supabase.from("app_axes").select("id, couleur"),
        supabase.from("entraineurs").select("id, prenom, nom"),
        seanceIds.length
          ? supabase.from("app_seance_joueurs").select("seance_id, joueur_id").in("seance_id", seanceIds)
          : Promise.resolve({ data: [] as { seance_id: string; joueur_id: string }[], error: null }),
      ]);
    if (axeError) v3LogError("app_axes occupation", axeError);
    if (coachError) v3LogError("entraineurs occupation", coachError);
    if (lienError) v3LogError("app_seance_joueurs occupation", lienError);

    const joueurIds = [...new Set((liens ?? []).map((l) => l.joueur_id as string))];
    const { data: joueurs, error: joueurError } = joueurIds.length
      ? await supabase.from("joueurs").select("id, prenom, nom").in("id", joueurIds)
      : { data: [] as { id: string; prenom: string; nom: string }[], error: null };
    if (joueurError) v3LogError("joueurs occupation", joueurError);

    const couleurByAxe = new Map((axes ?? []).map((a) => [a.id as string, (a.couleur as string) ?? null]));
    const coachById = new Map(
      (coachs ?? []).map((c) => [c.id as string, v3NomComplet(String(c.prenom ?? ""), String(c.nom ?? ""))])
    );
    const joueurById = new Map(
      (joueurs ?? []).map((j) => [j.id as string, v3NomCourt(String(j.prenom ?? ""), String(j.nom ?? ""))])
    );
    const joueursBySeance = new Map<string, string[]>();
    for (const lien of liens ?? []) {
      const list = joueursBySeance.get(lien.seance_id as string) ?? [];
      const nom = joueurById.get(lien.joueur_id as string);
      if (nom) list.push(nom);
      joueursBySeance.set(lien.seance_id as string, list);
    }

    return rows.map((row) => ({
      id: row.id as string,
      terrain_id: row.terrain_id as string,
      heure_debut: String(row.heure_debut ?? "00:00:00"),
      duree_minutes: Number(row.duree_minutes ?? 60),
      note: (row.note as string) ?? null,
      axe_id: (row.axe_id as string) ?? null,
      coach_id: (row.coach_id as string) ?? null,
      couleur: row.axe_id ? couleurByAxe.get(row.axe_id as string) ?? null : null,
      joueursLabel: (joueursBySeance.get(row.id as string) ?? []).join(", ") || null,
      coachNom: v3CoachsNoms(coachById, row.coach_id, row.coach2_id),
    }));
  }

  return [];
}

type V3SeanceKineJour = {
  id: string;
  heure_debut: string;
  duree_minutes: number;
  couleur: string | null;
  joueursLabel: string | null;
  coachNom: string | null;
};

async function loadSeancesKineJour(dateIso: string): Promise<V3SeanceKineJour[]> {
  if (!isSupabaseConfigured()) return [];
  const clients = await getOccupancyClients();

  for (const supabase of clients) {
    const { data: axes, error: axeError } = await supabase.from("app_axes").select("id, cle, nom, couleur");
    if (axeError) {
      v3LogError("app_axes kine", axeError);
      continue;
    }
    const kineAxes = new Map<string, string | null>();
    for (const axe of axes ?? []) {
      if (v3AxeEstKine(axe.cle as string, axe.nom as string)) {
        kineAxes.set(axe.id as string, (axe.couleur as string) ?? null);
      }
    }
    if (!kineAxes.size) return [];

    const { data, error } = await supabase
      .from("app_seances")
      .select("id, heure_debut, duree_minutes, annulee, axe_id, axe2_id, coach_id, coach2_id")
      .eq("date_seance", dateIso)
      .eq("annulee", false);
    if (error) {
      v3LogError("app_seances kine jour", error);
      continue;
    }

    const rows = (data ?? []).filter((row) => {
      const axe1 = row.axe_id as string;
      const axe2 = (row.axe2_id as string) ?? "";
      return kineAxes.has(axe1) || (axe2 ? kineAxes.has(axe2) : false);
    });
    const seanceIds = rows.map((row) => row.id as string);
    const [{ data: coachs, error: coachError }, { data: liens, error: lienError }] = await Promise.all([
      supabase.from("entraineurs").select("id, prenom, nom"),
      seanceIds.length
        ? supabase.from("app_seance_joueurs").select("seance_id, joueur_id").in("seance_id", seanceIds)
        : Promise.resolve({ data: [] as { seance_id: string; joueur_id: string }[], error: null }),
    ]);
    if (coachError) v3LogError("entraineurs kine", coachError);
    if (lienError) v3LogError("app_seance_joueurs kine", lienError);

    const joueurIds = [...new Set((liens ?? []).map((l) => l.joueur_id as string))];
    const { data: joueurs, error: joueurError } = joueurIds.length
      ? await supabase.from("joueurs").select("id, prenom, nom").in("id", joueurIds)
      : { data: [] as { id: string; prenom: string; nom: string }[], error: null };
    if (joueurError) v3LogError("joueurs kine", joueurError);

    const coachById = new Map(
      (coachs ?? []).map((c) => [c.id as string, v3NomComplet(String(c.prenom ?? ""), String(c.nom ?? ""))])
    );
    const joueurById = new Map(
      (joueurs ?? []).map((j) => [j.id as string, v3NomCourt(String(j.prenom ?? ""), String(j.nom ?? ""))])
    );
    const joueursBySeance = new Map<string, string[]>();
    for (const lien of liens ?? []) {
      const list = joueursBySeance.get(lien.seance_id as string) ?? [];
      const nom = joueurById.get(lien.joueur_id as string);
      if (nom) list.push(nom);
      joueursBySeance.set(lien.seance_id as string, list);
    }

    return rows
      .map((row) => {
        const axe1 = row.axe_id as string;
        const axe2 = (row.axe2_id as string) ?? "";
        const couleur = kineAxes.get(axe1) ?? (axe2 ? kineAxes.get(axe2) ?? null : null);
        return {
          id: row.id as string,
          heure_debut: String(row.heure_debut ?? "00:00:00"),
          duree_minutes: Number(row.duree_minutes ?? 60),
          couleur,
          joueursLabel: (joueursBySeance.get(row.id as string) ?? []).join(", ") || null,
          coachNom: v3KineIntervenant(v3CoachsNoms(coachById, row.coach_id, row.coach2_id)),
        };
      })
      .sort((a, b) => a.heure_debut.localeCompare(b.heure_debut));
  }

  return [];
}

/** Séances Tennis (axe ou axe2) non annulées, avec terrain, pour un jour. */
export async function loadSeancesTennisJour(
  dateIso: string,
  excludeSeanceId?: string | null
): Promise<V3SeanceTerrainJour[]> {
  if (!isSupabaseConfigured()) return [];
  const tennisIds = await loadTennisAxeIds();
  const clients = await getOccupancyClients();

  for (const supabase of clients) {
    const { data, error } = await supabase
      .from("app_seances")
      .select("id, terrain_id, heure_debut, duree_minutes, annulee, note, axe_id, axe2_id")
      .eq("date_seance", dateIso)
      .eq("annulee", false)
      .not("terrain_id", "is", null);

    if (error) {
      v3LogError("app_seances tennis jour", error);
      continue;
    }

    return (data ?? [])
      .filter((row) => {
        if (excludeSeanceId && row.id === excludeSeanceId) return false;
        const axe1 = row.axe_id as string;
        const axe2 = (row.axe2_id as string) ?? "";
        if (!tennisIds.size) return true;
        return tennisIds.has(axe1) || (axe2 ? tennisIds.has(axe2) : false);
      })
      .map((row) => ({
        id: row.id as string,
        terrain_id: row.terrain_id as string,
        heure_debut: String(row.heure_debut ?? "00:00:00"),
        duree_minutes: Number(row.duree_minutes ?? 60),
        note: (row.note as string) ?? null,
      }));
  }

  return [];
}

function busyTerrainIds(params: {
  dateIso: string;
  heureDebut: string;
  dureeMinutes: number;
  terrains: V3Terrain[];
  reservations: V3ReservationJour[];
  seances: V3SeanceTerrainJour[];
}): Set<string> {
  const slot = seanceRange(params.dateIso, params.heureDebut, params.dureeMinutes);
  const busy = new Set<string>();
  const known = new Set(params.terrains.map((t) => t.id));

  for (const resa of params.reservations) {
    if (!known.has(resa.infrastructure_id)) continue;
    const range = resaRange(params.dateIso, resa);
    if (rangesOverlap(slot.debut, slot.fin, range.debut, range.fin)) {
      busy.add(resa.infrastructure_id);
    }
  }

  for (const seance of params.seances) {
    if (!known.has(seance.terrain_id)) continue;
    const range = seanceRange(params.dateIso, seance.heure_debut, seance.duree_minutes);
    if (rangesOverlap(slot.debut, slot.fin, range.debut, range.fin)) {
      busy.add(seance.terrain_id);
    }
  }

  return busy;
}

/**
 * Terrains libres sur [heure, heure+durée] :
 * aucune réservation back-office ni séance Tennis (hors séance en cours d'édition).
 */
export async function listTerrainsLibresPourCreneau(params: {
  dateSeance: string;
  heureDebut: string;
  dureeMinutes: number;
  excludeSeanceId?: string | null;
}): Promise<{ terrains: V3Terrain[]; busyIds: string[]; error: string | null }> {
  try {
    const terrains = await loadTerrainsActifs();
    const reservations = await loadReservationsJour(params.dateSeance);
    const seances = await loadSeancesTennisJour(params.dateSeance, params.excludeSeanceId);
    const duree = Number.isFinite(params.dureeMinutes) && params.dureeMinutes > 0 ? params.dureeMinutes : 60;
    const busy = busyTerrainIds({
      dateIso: params.dateSeance,
      heureDebut: params.heureDebut || "09:00",
      dureeMinutes: duree,
      terrains,
      reservations,
      seances,
    });

    return {
      terrains: terrains.filter((t) => !busy.has(t.id)),
      busyIds: [...busy],
      error: terrains.length ? null : "Aucun court Tennis V3 lu depuis infrastructures.",
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    v3LogError("listTerrainsLibresPourCreneau", message);
    return { terrains: [], busyIds: [], error: message };
  }
}

/** Lecture : lieux V3, réservations back-office + séances avec terrain_id. */
export async function loadOccupationJour(dateIso: string): Promise<V3OccupationJour> {
  const empty: V3OccupationJour = {
    date: dateIso,
    terrains: [],
    creneaux: [],
    blocs: [],
    joursSemaine: [],
    taux: 0,
  };
  if (!isSupabaseConfigured()) return empty;

  const lieux = await loadLieuxV3Actifs();
  const terrains: V3Terrain[] = [
    ...lieux,
    { id: V3_KINE_COL_ID, nom: "Kiné", statut: "disponible", surface: null },
  ];
  // Toutes les lectures du jour partent en parallèle (auparavant : en série, une par une).
  const [resaRows, seanceRows, kineRows, blocs, joursSemaine] = await Promise.all([
    loadReservationsJour(dateIso),
    loadSeancesLieuJour(dateIso),
    loadSeancesKineJour(dateIso),
    loadBlocsOccupationJour(dateIso, terrains),
    loadJoursSemaineOccupation(dateIso),
  ]);

  type CellInfo = {
    label: string;
    couleur: string | null;
    joueursLabel: string | null;
    coachNom: string | null;
    horaire: string | null;
  };
  const occupied = new Map<string, CellInfo>();
  const kineOccupied = new Map<string, V3OccupationItem[]>();

  function horaireFromDates(debut: Date, fin: Date): string {
    const a = `${String(debut.getHours()).padStart(2, "0")}:${String(debut.getMinutes()).padStart(2, "0")}`;
    const b = `${String(fin.getHours()).padStart(2, "0")}:${String(fin.getMinutes()).padStart(2, "0")}`;
    return `${v3HeureAffiche(a)}–${v3HeureAffiche(b)}`;
  }

  for (const resa of resaRows) {
    const terrainId = resa.infrastructure_id;
    if (!terrains.some((t) => t.id === terrainId)) continue;
    const { debut, fin } = resaRange(dateIso, resa);
    const info: CellInfo = {
      label: resa.notes || "Réservé",
      couleur: null,
      joueursLabel: resa.notes || null,
      coachNom: null,
      horaire: horaireFromDates(debut, fin),
    };
    for (const heure of hoursCovered(debut, fin)) {
      occupied.set(`${terrainId}|${heure}`, info);
    }
  }

  for (const seance of seanceRows) {
    if (!terrains.some((t) => t.id === seance.terrain_id)) continue;
    const { debut, fin } = seanceRange(dateIso, seance.heure_debut, seance.duree_minutes);
    const info: CellInfo = {
      label: seance.joueursLabel || seance.note || "Séance",
      couleur: seance.couleur ?? null,
      joueursLabel: seance.joueursLabel ?? null,
      coachNom: seance.coachNom ?? null,
      horaire: v3CreneauAffiche(seance.heure_debut, seance.duree_minutes, "–"),
    };
    for (const heure of hoursCovered(debut, fin)) {
      occupied.set(`${seance.terrain_id}|${heure}`, info);
    }
  }

  for (const seance of kineRows) {
    const { debut, fin } = seanceRange(dateIso, seance.heure_debut, seance.duree_minutes);
    const item: V3OccupationItem = {
      joueursLabel: seance.joueursLabel,
      coachNom: seance.coachNom,
      horaire: v3CreneauAffiche(seance.heure_debut, seance.duree_minutes, "–"),
      couleur: seance.couleur,
    };
    for (const heure of hoursCovered(debut, fin)) {
      const key = `${V3_KINE_COL_ID}|${heure}`;
      const list = kineOccupied.get(key) ?? [];
      list.push(item);
      kineOccupied.set(key, list);
    }
  }

  const courtIds = new Set(lieux.filter((t) => V3_COURTS_TENNIS_IDS.includes(t.id)).map((t) => t.id));
  const creneaux: V3CreneauOccupation[] = [];
  let busy = 0;
  const total = courtIds.size * V3_HEURES.length;
  for (const terrain of terrains) {
    for (const heure of V3_HEURES) {
      const kineItems = terrain.id === V3_KINE_COL_ID ? kineOccupied.get(`${terrain.id}|${heure}`) ?? [] : [];
      const info = terrain.id === V3_KINE_COL_ID ? null : occupied.get(`${terrain.id}|${heure}`) ?? null;
      const items =
        terrain.id === V3_KINE_COL_ID
          ? kineItems
          : info
            ? [
                {
                  joueursLabel: info.joueursLabel,
                  coachNom: info.coachNom,
                  horaire: info.horaire,
                  couleur: info.couleur,
                },
              ]
            : [];
      const first = items[0] ?? null;
      const occupe = items.length > 0;
      if (occupe && courtIds.has(terrain.id)) busy += 1;
      creneaux.push({
        terrainId: terrain.id,
        heure,
        occupe,
        label: first?.joueursLabel ?? info?.label ?? null,
        couleur: first?.couleur ?? info?.couleur ?? null,
        joueursLabel: first?.joueursLabel ?? null,
        coachNom: first?.coachNom ?? null,
        horaire: first?.horaire ?? null,
        items,
      });
    }
  }

  return {
    date: dateIso,
    terrains,
    creneaux,
    blocs,
    joursSemaine,
    taux: total === 0 ? 0 : Math.round((busy / total) * 100),
  };
}

function nomCompletJoueur(prenom: string, nom: string): string {
  const n = v3NomComplet(prenom, nom);
  return n === "—" ? "Joueur" : n;
}

function heureDepuisDate(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

async function loadJoursSemaineOccupation(dateIso: string): Promise<V3JourSemaine[]> {
  const days = v3WeekDates(dateIso);
  const empty = days.map((date) => ({ date, count: 0, couleur: null as string | null }));
  const clients = await getOccupancyClients();
  for (const supabase of clients) {
    const { data, error } = await supabase
      .from("app_seances")
      .select("date_seance, axe_id")
      .gte("date_seance", days[0]!)
      .lte("date_seance", days[6]!)
      .eq("annulee", false);
    if (error) {
      v3LogError("app_seances semaine terrains", error);
      continue;
    }
    const { data: axes } = await supabase.from("app_axes").select("id, couleur");
    const couleurByAxe = new Map((axes ?? []).map((a) => [a.id as string, (a.couleur as string) ?? null]));
    const byDay = new Map(empty.map((d) => [d.date, { ...d }]));
    for (const row of data ?? []) {
      const date = String(row.date_seance);
      const day = byDay.get(date);
      if (!day) continue;
      day.count += 1;
      if (!day.couleur && row.axe_id) day.couleur = couleurByAxe.get(row.axe_id as string) ?? null;
    }
    return days.map((date) => byDay.get(date)!);
  }
  return empty;
}

type V3BlocsPeriode = {
  parJour: Record<string, V3OccupationBloc[]>;
  joursSemaine: V3JourSemaine[];
};

/** Séances et réservations de plusieurs jours, en une lecture (pas un aller-retour par jour). */
async function loadBlocsOccupationDates(dates: string[], terrains: V3Terrain[]): Promise<V3BlocsPeriode> {
  const parJour: Record<string, V3OccupationBloc[]> = {};
  for (const date of dates) parJour[date] = [];
  const joursSemaine: V3JourSemaine[] = dates.map((date) => ({ date, count: 0, couleur: null }));
  if (!dates.length) return { parJour, joursSemaine };

  const debut = dates[0]!;
  const fin = dates[dates.length - 1]!;
  const known = new Set(terrains.map((t) => t.id));
  const clients = await getOccupancyClients();

  for (const supabase of clients) {
    const { data, error } = await supabase
      .from("app_seances")
      .select(
        "id, programme_id, date_seance, heure_debut, duree_minutes, axe_id, axe2_id, terrain_id, lieu, coach_id, coach2_id, note, modifiee, annulee, stage_id"
      )
      .gte("date_seance", debut)
      .lte("date_seance", fin)
      .eq("annulee", false)
      .order("date_seance", { ascending: true })
      .order("heure_debut", { ascending: true });
    if (error) {
      v3LogError("app_seances blocs terrains", error);
      continue;
    }

    const rows = data ?? [];
    const seanceIds = rows.map((row) => row.id as string);
    const programmeIds = [...new Set(rows.map((row) => row.programme_id as string))];
    const [{ data: axes }, { data: coachs }, { data: liens }, { data: programmes }] = await Promise.all([
      supabase.from("app_axes").select("id, cle, nom, emoji, couleur"),
      supabase.from("entraineurs").select("id, prenom, nom"),
      seanceIds.length
        ? supabase.from("app_seance_joueurs").select("seance_id, joueur_id").in("seance_id", seanceIds)
        : Promise.resolve({ data: [] as { seance_id: string; joueur_id: string }[] }),
      programmeIds.length
        ? supabase.from("app_programmes").select("id, statut").in("id", programmeIds)
        : Promise.resolve({ data: [] as { id: string; statut: string }[] }),
    ]);

    const stageIds = [...new Set(rows.map((row) => row.stage_id as string | null).filter((x): x is string => Boolean(x)))];
    const { data: stageRows } = stageIds.length
      ? await supabase.from("app_stages").select("id, intitule").in("id", stageIds)
      : { data: [] as { id: string; intitule: string }[] };
    const stageNom = new Map((stageRows ?? []).map((st) => [st.id as string, String(st.intitule ?? "Stage")]));
    const joueurIds = [...new Set((liens ?? []).map((l) => l.joueur_id as string))];
    const { data: joueurs } = joueurIds.length
      ? await supabase.from("joueurs").select("id, prenom, nom").in("id", joueurIds)
      : { data: [] as { id: string; prenom: string; nom: string }[] };

    const axeById = new Map(
      (axes ?? []).map((a) => [
        a.id as string,
        {
          cle: String(a.cle ?? ""),
          nom: String(a.nom ?? "Axe"),
          emoji: String(a.emoji ?? ""),
          couleur: (a.couleur as string) ?? null,
        },
      ])
    );
    const coachById = new Map(
      (coachs ?? []).map((c) => [
        c.id as string,
        nomCompletJoueur(String(c.prenom ?? ""), String(c.nom ?? "")),
      ])
    );
    const joueurById = new Map(
      (joueurs ?? []).map((j) => [
        j.id as string,
        {
          court: v3NomCourt(String(j.prenom ?? ""), String(j.nom ?? "")),
          complet: nomCompletJoueur(String(j.prenom ?? ""), String(j.nom ?? "")),
        },
      ])
    );
    const statutByProgramme = new Map((programmes ?? []).map((p) => [p.id as string, String(p.statut ?? "brouillon")]));
    const joueursBySeance = new Map<string, string[]>();
    for (const lien of liens ?? []) {
      const list = joueursBySeance.get(lien.seance_id as string) ?? [];
      list.push(lien.joueur_id as string);
      joueursBySeance.set(lien.seance_id as string, list);
    }

    for (const row of rows) {
      const dateSeance = String(row.date_seance).slice(0, 10);
      const dest = parJour[dateSeance];
      const meta = joursSemaine.find((j) => j.date === dateSeance);
      if (meta) {
        meta.count += 1;
        if (!meta.couleur && row.axe_id) meta.couleur = axeById.get(row.axe_id as string)?.couleur ?? null;
      }
      if (!dest) continue;
      const axe = row.axe_id ? axeById.get(row.axe_id as string) : undefined;
      const axe2 = row.axe2_id ? axeById.get(row.axe2_id as string) : undefined;
      const ids = joueursBySeance.get(row.id as string) ?? [];
      const joueursCourts = ids.map((id) => joueurById.get(id)?.court).filter((n): n is string => Boolean(n));
      const joueursComplets = ids.map((id) => joueurById.get(id)?.complet).filter((n): n is string => Boolean(n));
      const heureDebut = v3HeureInput(String(row.heure_debut ?? "00:00"));
      const dureeMinutes = Number(row.duree_minutes ?? 60);
      const statutProgramme = statutByProgramme.get(row.programme_id as string) ?? "brouillon";
      const statut = row.annulee
        ? "Annulée"
        : row.modifiee
          ? "Modifiée"
          : statutProgramme === "publie"
            ? "Publiée"
            : "Brouillon";
      const axesChips = [axe, axe2]
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .map((item) => ({ label: `${item.emoji} ${item.nom}`.trim(), couleur: item.couleur }));
      const axeLabel = axesChips.map((item) => item.label).join(" + ");
      const base = {
        kind: "seance" as const,
        seanceId: row.id as string,
        heureDebut,
        dureeMinutes,
        couleur: axe?.couleur ?? axe2?.couleur ?? null,
        joueursCourts,
        joueursComplets,
        coachNom: v3CoachsNoms(coachById, row.coach_id, row.coach2_id),
        axeLabel: axeLabel || null,
        axes: axesChips,
        horaire: v3CreneauAffiche(heureDebut, dureeMinutes, "–"),
        lieu: null as string | null,
        note: (row.note as string) ?? null,
        statut,
        modifiee: Boolean(row.modifiee),
        stageNom: row.stage_id ? stageNom.get(row.stage_id as string) ?? "Stage" : null,
      };

      const terrainId = (row.terrain_id as string) ?? "";
      if (terrainId && known.has(terrainId) && terrainId !== V3_KINE_COL_ID) {
        const lieuNom = terrains.find((t) => t.id === terrainId)?.nom ?? null;
        dest.push({
          ...base,
          id: `${row.id}:${terrainId}`,
          terrainId,
          lieu: (row.lieu as string) || lieuNom,
        });
      }

      const kine =
        (axe && v3AxeEstKine(axe.cle, axe.nom)) ||
        (axe2 && v3AxeEstKine(axe2.cle, axe2.nom));
      if (kine) {
        dest.push({
          ...base,
          id: `${row.id}:kine`,
          terrainId: V3_KINE_COL_ID,
          couleur: axe && v3AxeEstKine(axe.cle, axe.nom) ? axe.couleur : axe2?.couleur ?? base.couleur,
          coachNom: v3KineIntervenant(base.coachNom),
          lieu: (row.lieu as string) || "Kiné",
        });
      }
    }
    const reservations = await lireReservationsPeriode(supabase, debut, dayBounds(fin).dayEnd);
    for (const date of dates) {
      const dest = parJour[date];
      if (!dest) continue;
      const { dayStart, dayEnd } = dayBounds(date);
      const borneDebut = new Date(dayStart).getTime();
      const borneFin = new Date(dayEnd).getTime();
      for (const resa of reservations) {
        if (!known.has(resa.infrastructure_id) || resa.infrastructure_id === V3_KINE_COL_ID) continue;
        const recouvre =
          new Date(resa.date_debut).getTime() < borneFin && new Date(resa.date_fin).getTime() > borneDebut;
        if (!recouvre) continue;
        const { debut: resaDebut, fin: resaFin } = resaRange(date, resa);
        const jourDebut = new Date(dayStart);
        const jourFin = new Date(dayEnd);
        const start = resaDebut < jourDebut ? jourDebut : resaDebut;
        const end = resaFin > jourFin ? jourFin : resaFin;
        if (!(start < end)) continue;
        const dureeMinutes = Math.max(1, Math.round((end.getTime() - start.getTime()) / 60_000));
        const heureDebut = heureDepuisDate(start);
        const lieuNom = terrains.find((t) => t.id === resa.infrastructure_id)?.nom ?? null;
        dest.push({
          id: `resa:${resa.id}`,
          kind: "reservation",
          seanceId: null,
          terrainId: resa.infrastructure_id,
          heureDebut,
          dureeMinutes,
          couleur: null,
          joueursCourts: resa.notes ? [resa.notes] : [],
          joueursComplets: resa.notes ? [resa.notes] : [],
          coachNom: null,
          axeLabel: "Réservation",
          axes: [],
          horaire: v3CreneauAffiche(heureDebut, dureeMinutes, "–"),
          lieu: lieuNom,
          note: resa.notes,
          statut: null,
          modifiee: false,
        });
      }
    }
    return { parJour, joursSemaine };
  }

  return { parJour, joursSemaine };
}

async function lireReservationsPeriode(
  supabase: SupabaseClient,
  debutIso: string,
  finExclusiveIso: string
): Promise<V3ReservationJour[]> {
  const withCreneau = await supabase
    .from("reservations_infrastructure")
    .select("id, infrastructure_id, date_debut, date_fin, statut, creneau, notes")
    .neq("statut", "annulee")
    .lt("date_debut", finExclusiveIso)
    .gt("date_fin", `${debutIso}T00:00:00`);
  const result = withCreneau.error
    ? await supabase
        .from("reservations_infrastructure")
        .select("id, infrastructure_id, date_debut, date_fin, statut, notes")
        .neq("statut", "annulee")
        .lt("date_debut", finExclusiveIso)
        .gt("date_fin", `${debutIso}T00:00:00`)
    : withCreneau;
  if (result.error) {
    v3LogError("reservations_infrastructure", result.error);
    return [];
  }
  return (result.data ?? []).map((row) => ({
    id: row.id as string,
    infrastructure_id: row.infrastructure_id as string,
    date_debut: String(row.date_debut),
    date_fin: String(row.date_fin),
    statut: String(row.statut ?? ""),
    creneau: "creneau" in row ? ((row as { creneau?: string | null }).creneau ?? null) : null,
    notes: (row.notes as string) ?? null,
  }));
}

async function loadBlocsOccupationJour(dateIso: string, terrains: V3Terrain[]): Promise<V3OccupationBloc[]> {
  const { parJour } = await loadBlocsOccupationDates([dateIso], terrains);
  return parJour[dateIso] ?? [];
}

export type V3OccupationNavigation = {
  weekStart: string;
  days: string[];
  terrains: V3Terrain[];
  parJour: Record<string, V3OccupationBloc[]>;
  joursSemaine: V3JourSemaine[];
  semaine: V3OccupationSemaine;
};

/** Une lecture pour les 7 jours : le changement de jour ne refait pas d'appel. */
export async function loadOccupationNavigation(dateIso: string): Promise<V3OccupationNavigation> {
  const days = v3WeekDates(dateIso);
  const lieux = await loadLieuxV3Actifs();
  const terrains: V3Terrain[] = [
    ...lieux,
    { id: V3_KINE_COL_ID, nom: "Kiné", statut: "disponible", surface: null },
  ];
  const { parJour, joursSemaine } = await loadBlocsOccupationDates(days, terrains);
  const cells: V3HeatCell[] = [];
  for (const date of days) {
    const blocs = parJour[date] ?? [];
    for (const terrain of terrains) {
      cells.push({
        terrainId: terrain.id,
        date,
        minutes: v3HeuresOccupees(blocs.filter((b) => b.terrainId === terrain.id)),
      });
    }
  }
  return {
    weekStart: days[0]!,
    days,
    terrains,
    parJour,
    joursSemaine,
    semaine: { days, terrains, cells },
  };
}

/**
 * Taux d'occupation de la semaine (heatmap). Une seule lecture des séances de la semaine
 * et des réservations, au lieu de reconstruire le détail complet des 7 jours un par un.
 */
export async function loadOccupationSemaine(dateIso: string): Promise<V3OccupationSemaine> {
  const days = v3WeekDates(dateIso);
  const lieux = await loadLieuxV3Actifs();
  const terrains: V3Terrain[] = [
    ...lieux,
    { id: V3_KINE_COL_ID, nom: "Kiné", statut: "disponible", surface: null },
  ];
  const known = new Set(terrains.map((t) => t.id));
  type Plage = { heureDebut: string; dureeMinutes: number };
  const parCle = new Map<string, Plage[]>();
  const ajoute = (terrainId: string, date: string, p: Plage) => {
    const k = `${terrainId}|${date}`;
    parCle.set(k, [...(parCle.get(k) ?? []), p]);
  };

  const clients = await getOccupancyClients();
  const [resasParJour] = await Promise.all([
    Promise.all(days.map((d) => loadReservationsJour(d))),
    (async () => {
      for (const supabase of clients) {
        const [{ data, error }, { data: axes }] = await Promise.all([
          supabase
            .from("app_seances")
            .select("date_seance, heure_debut, duree_minutes, terrain_id, axe_id, axe2_id")
            .gte("date_seance", days[0]!)
            .lte("date_seance", days[6]!)
            .eq("annulee", false),
          supabase.from("app_axes").select("id, cle, nom"),
        ]);
        if (error) {
          v3LogError("app_seances semaine heatmap", error);
          continue;
        }
        const kine = new Set(
          (axes ?? []).filter((a) => v3AxeEstKine(String(a.cle ?? ""), String(a.nom ?? ""))).map((a) => a.id as string)
        );
        for (const row of data ?? []) {
          const date = String(row.date_seance);
          const p = { heureDebut: v3HeureInput(String(row.heure_debut ?? "00:00")), dureeMinutes: Number(row.duree_minutes ?? 60) };
          const terrainId = (row.terrain_id as string) ?? "";
          if (terrainId && known.has(terrainId) && terrainId !== V3_KINE_COL_ID) ajoute(terrainId, date, p);
          if (kine.has(row.axe_id as string) || (row.axe2_id && kine.has(row.axe2_id as string))) ajoute(V3_KINE_COL_ID, date, p);
        }
        return;
      }
    })(),
  ]);

  days.forEach((date, i) => {
    const dayStart = new Date(`${date}T00:00:00`);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);
    for (const resa of resasParJour[i] ?? []) {
      if (!known.has(resa.infrastructure_id) || resa.infrastructure_id === V3_KINE_COL_ID) continue;
      const { debut, fin } = resaRange(date, resa);
      const start = debut < dayStart ? dayStart : debut;
      const end = fin > dayEnd ? dayEnd : fin;
      if (!(start < end)) continue;
      ajoute(resa.infrastructure_id, date, {
        heureDebut: heureDepuisDate(start),
        dureeMinutes: Math.max(1, Math.round((end.getTime() - start.getTime()) / 60_000)),
      });
    }
  });

  const cells: V3HeatCell[] = [];
  for (const date of days) {
    for (const terrain of terrains) {
      const plages = parCle.get(`${terrain.id}|${date}`) ?? [];
      cells.push({
        terrainId: terrain.id,
        date,
        minutes: v3HeuresOccupees(plages as unknown as V3OccupationBloc[]),
      });
    }
  }
  return { days, terrains, cells };
}

/** Noms du ou des coachs d'une séance (« A + B »). */
function v3CoachsNoms(coachById: Map<string, string>, ...ids: unknown[]): string | null {
  const noms = ids
    .map((id) => (id ? coachById.get(id as string) || null : null))
    .filter((n): n is string => Boolean(n));
  return noms.length ? [...new Set(noms)].join(" + ") : null;
}

/** Colonne Kiné : le kiné du Centre est toujours affiché, avec le coach de la séance s'il est différent. */
function v3KineIntervenant(coachNom: string | null): string {
  if (!coachNom) return `${V3_KINE_NOM} (kiné)`;
  const [prenom, ...rest] = coachNom.split(" ");
  if (v3EstKinePersonne(prenom, rest.join(" "))) return `${coachNom} (kiné)`;
  return `${V3_KINE_NOM} (kiné) · coach ${coachNom}`;
}

/** Intervalles occupés par terrain pour un jour (minutes depuis minuit), avec libellé — séances et réservations. */
export async function v3IntervallesOccupes(
  dateIso: string,
  options: { excludeStageId?: string | null } = {}
): Promise<{ terrains: V3Terrain[]; occupes: Map<string, { debut: number; fin: number; label: string; stageId: string | null }[]> }> {
  const terrains = await loadLieuxV3Actifs();
  const occupes = new Map<string, { debut: number; fin: number; label: string; stageId: string | null }[]>();
  const push = (id: string, debut: number, fin: number, label: string, stageId: string | null) => {
    occupes.set(id, [...(occupes.get(id) ?? []), { debut, fin, label, stageId }]);
  };
  const minutes = (d: Date) => d.getHours() * 60 + d.getMinutes();
  for (const resa of await loadReservationsJour(dateIso)) {
    const r = resaRange(dateIso, resa);
    const jour = new Date(`${dateIso}T00:00:00`);
    const debut = r.debut < jour ? 0 : minutes(r.debut);
    const finJour = new Date(jour.getTime() + 86_400_000);
    const fin = r.fin >= finJour ? 24 * 60 : minutes(r.fin);
    push(resa.infrastructure_id, debut, Math.max(debut + 1, fin), resa.notes?.trim() || "Réservation", null);
  }
  const clients = await getOccupancyClients();
  for (const supabase of clients) {
    const { data, error } = await supabase
      .from("app_seances")
      .select("id, terrain_id, heure_debut, duree_minutes, note, stage_id, stage_planif")
      .eq("date_seance", dateIso)
      .eq("annulee", false)
      .not("terrain_id", "is", null);
    if (error) {
      v3LogError("v3IntervallesOccupes", error);
      continue;
    }
    for (const row of data ?? []) {
      if (options.excludeStageId && row.stage_id === options.excludeStageId && row.stage_planif) continue;
      const [h, m] = String(row.heure_debut ?? "00:00").split(":").map(Number);
      const debut = (h ?? 0) * 60 + (m ?? 0);
      push(row.terrain_id as string, debut, debut + Math.max(1, Number(row.duree_minutes ?? 60)), (row.note as string)?.trim() || "Séance", (row.stage_id as string) ?? null);
    }
    break;
  }
  return { terrains, occupes };
}
