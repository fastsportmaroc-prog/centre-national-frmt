import "server-only";

import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { V3_HEURES } from "./format";

export type V3Terrain = {
  id: string;
  nom: string;
  statut: string;
};

export type V3CreneauOccupation = {
  terrainId: string;
  heure: string;
  occupe: boolean;
  label: string | null;
};

export type V3OccupationJour = {
  date: string;
  terrains: V3Terrain[];
  creneaux: V3CreneauOccupation[];
  taux: number;
};

function isTerrainRow(type: string | null | undefined): boolean {
  const t = (type ?? "").toLowerCase();
  return t === "terrain" || t.includes("terrain") || t === "court";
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

/** Lecture : infrastructures, reservations_infrastructure (existant) + app_seances Tennis. */
export async function loadOccupationJour(dateIso: string): Promise<V3OccupationJour> {
  const empty: V3OccupationJour = { date: dateIso, terrains: [], creneaux: [], taux: 0 };
  if (!isSupabaseConfigured()) return empty;

  const supabase = await getSupabaseServerDataClient();

  const { data: infraRows, error: infraError } = await supabase
    .from("infrastructures")
    .select("id, nom, type, actif, statut")
    .eq("actif", true)
    .order("nom");

  if (infraError) {
    console.warn("[v3] infrastructures:", infraError.message);
    return empty;
  }

  const terrains: V3Terrain[] = (infraRows ?? [])
    .filter((row) => isTerrainRow(row.type as string))
    .map((row) => ({
      id: row.id as string,
      nom: (row.nom as string) ?? "Terrain",
      statut: (row.statut as string) ?? "disponible",
    }));

  const dayStart = `${dateIso}T00:00:00`;
  const next = new Date(`${dateIso}T00:00:00`);
  next.setDate(next.getDate() + 1);
  const dayEnd = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}T00:00:00`;

  const resaQuery = () =>
    supabase
      .from("reservations_infrastructure")
      .select("id, infrastructure_id, date_debut, date_fin, statut, notes")
      .neq("statut", "annulee")
      .lt("date_debut", dayEnd)
      .gt("date_fin", dayStart);

  const withCreneau = await supabase
    .from("reservations_infrastructure")
    .select("id, infrastructure_id, date_debut, date_fin, statut, creneau, notes")
    .neq("statut", "annulee")
    .lt("date_debut", dayEnd)
    .gt("date_fin", dayStart);

  const resaResult = withCreneau.error ? await resaQuery() : withCreneau;
  if (resaResult.error) {
    console.warn("[v3] reservations_infrastructure:", resaResult.error.message);
  }
  const resaRows = resaResult.data;

  const occupied = new Map<string, string>();
  for (const resa of resaRows ?? []) {
    const terrainId = resa.infrastructure_id as string;
    if (!terrains.some((t) => t.id === terrainId)) continue;

    let debut = new Date(resa.date_debut as string);
    let fin = new Date(resa.date_fin as string);
    const fromCreneau = creneauToRange(dateIso, (resa.creneau as string) ?? null);
    if (fromCreneau && Number.isNaN(debut.getTime())) {
      debut = fromCreneau.debut;
      fin = fromCreneau.fin;
    } else if (fromCreneau && debut.getHours() === 0 && fin.getHours() === 0) {
      debut = fromCreneau.debut;
      fin = fromCreneau.fin;
    }

    const label = (resa.notes as string) || "Réservé";
    for (const heure of hoursCovered(debut, fin)) {
      occupied.set(`${terrainId}|${heure}`, label);
    }
  }

  const { data: seanceRows, error: seanceError } = await supabase
    .from("app_seances")
    .select("id, terrain_id, date_seance, heure_debut, duree_minutes, annulee, note")
    .eq("date_seance", dateIso)
    .eq("annulee", false)
    .not("terrain_id", "is", null);

  if (seanceError) {
    console.warn("[v3] app_seances:", seanceError.message);
  }

  for (const seance of seanceRows ?? []) {
    const terrainId = seance.terrain_id as string;
    if (!terrains.some((t) => t.id === terrainId)) continue;
    const heureDebut = String(seance.heure_debut ?? "00:00:00");
    const [hh, mm] = heureDebut.split(":").map(Number);
    const debut = new Date(`${dateIso}T00:00:00`);
    debut.setHours(hh ?? 0, mm ?? 0, 0, 0);
    const fin = new Date(debut.getTime() + Number(seance.duree_minutes ?? 60) * 60_000);
    const label = (seance.note as string) || "Séance Tennis";
    for (const heure of hoursCovered(debut, fin)) {
      occupied.set(`${terrainId}|${heure}`, label);
    }
  }

  const creneaux: V3CreneauOccupation[] = [];
  let busy = 0;
  const total = terrains.length * V3_HEURES.length;
  for (const terrain of terrains) {
    for (const heure of V3_HEURES) {
      const label = occupied.get(`${terrain.id}|${heure}`) ?? null;
      const occupe = label !== null;
      if (occupe) busy += 1;
      creneaux.push({ terrainId: terrain.id, heure, occupe, label });
    }
  }

  return {
    date: dateIso,
    terrains,
    creneaux,
    taux: total === 0 ? 0 : Math.round((busy / total) * 100),
  };
}

