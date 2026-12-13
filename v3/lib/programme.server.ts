import "server-only";

import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { v3WeekDates } from "./format";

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
  axeNom: string;
  axeEmoji: string;
  axeCouleur: string;
  axeCle: string;
  axe2Nom: string | null;
  axe2Emoji: string | null;
  terrainId: string | null;
  terrainNom: string | null;
  lieu: string | null;
  coachNom: string | null;
  note: string | null;
  modifiee: boolean;
  annulee: boolean;
  statutProgramme: string;
  joueurs: { id: string; prenom: string; nom: string }[];
};

export type V3ProgrammeLoad = {
  ready: boolean;
  error: string | null;
  axes: V3AxeRow[];
  seances: V3SeanceView[];
};

function isMissingRelation(message: string): boolean {
  const m = message.toLowerCase();
  return m.includes("does not exist") || m.includes("schema cache") || m.includes("could not find");
}

function formatTime(raw: string): string {
  return raw.slice(0, 5);
}

export async function loadAxes(): Promise<V3AxeRow[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await getSupabaseServerDataClient();
  const { data, error } = await supabase
    .from("app_axes")
    .select("id, cle, nom, emoji, couleur, lieu_requis")
    .eq("actif", true)
    .order("nom");
  if (error) {
    console.warn("[v3] app_axes:", error.message);
    return [];
  }
  return (data ?? []) as V3AxeRow[];
}

async function loadSeancesBetween(params: {
  dateDebut: string;
  dateFin: string;
  joueurId: string | null;
  staff: boolean;
}): Promise<V3ProgrammeLoad> {
  const empty: V3ProgrammeLoad = { ready: false, error: null, axes: [], seances: [] };
  if (!isSupabaseConfigured()) {
    return { ...empty, error: "Supabase non configuré." };
  }

  const supabase = await getSupabaseServerDataClient();
  const axes = await loadAxes();
  if (axes.length === 0) {
    const probe = await supabase.from("app_axes").select("id").limit(1);
    if (probe.error) {
      return {
        ready: false,
        error: isMissingRelation(probe.error.message)
          ? "Tables app_* absentes. Appliquez supabase/migrations/065_app_cne_planning_phase1.sql dans Supabase."
          : probe.error.message,
        axes: [],
        seances: [],
      };
    }
  }

  let query = supabase
    .from("app_seances")
    .select(
      "id, programme_id, date_seance, heure_debut, duree_minutes, axe_id, axe2_id, terrain_id, lieu, coach_id, note, modifiee, annulee"
    )
    .gte("date_seance", params.dateDebut)
    .lte("date_seance", params.dateFin)
    .eq("annulee", false)
    .order("date_seance")
    .order("heure_debut");

  const { data: seanceRows, error: seanceError } = await query;
  if (seanceError) {
    return {
      ready: false,
      error: isMissingRelation(seanceError.message)
        ? "Tables app_* absentes. Appliquez supabase/migrations/065_app_cne_planning_phase1.sql dans Supabase."
        : seanceError.message,
      axes,
      seances: [],
    };
  }

  const rows = seanceRows ?? [];
  const programmeIds = [...new Set(rows.map((r) => r.programme_id as string))];
  const seanceIds = rows.map((r) => r.id as string);

  const [{ data: programmes }, { data: liens }, { data: terrains }, { data: coachs }] =
    await Promise.all([
      programmeIds.length
        ? supabase.from("app_programmes").select("id, statut").in("id", programmeIds)
        : Promise.resolve({ data: [] as { id: string; statut: string }[] }),
      seanceIds.length
        ? supabase.from("app_seance_joueurs").select("seance_id, joueur_id").in("seance_id", seanceIds)
        : Promise.resolve({ data: [] as { seance_id: string; joueur_id: string }[] }),
      supabase.from("infrastructures").select("id, nom"),
      supabase.from("entraineurs").select("id, prenom, nom"),
    ]);

  const statutByProgramme = new Map((programmes ?? []).map((p) => [p.id, p.statut]));
  const terrainNom = new Map((terrains ?? []).map((t) => [t.id as string, t.nom as string]));
  const coachNom = new Map(
    (coachs ?? []).map((c) => [c.id as string, `${c.prenom ?? ""} ${c.nom ?? ""}`.trim()])
  );
  const axeById = new Map(axes.map((a) => [a.id, a]));

  const joueurIds = [...new Set((liens ?? []).map((l) => l.joueur_id))];
  const { data: joueurs } = joueurIds.length
    ? await supabase.from("joueurs").select("id, prenom, nom").in("id", joueurIds)
    : { data: [] as { id: string; prenom: string; nom: string }[] };
  const joueurById = new Map((joueurs ?? []).map((j) => [j.id, j]));

  const liensBySeance = new Map<string, string[]>();
  for (const lien of liens ?? []) {
    const list = liensBySeance.get(lien.seance_id) ?? [];
    list.push(lien.joueur_id);
    liensBySeance.set(lien.seance_id, list);
  }

  const seances: V3SeanceView[] = [];
  for (const row of rows) {
    const statut = statutByProgramme.get(row.programme_id as string) ?? "brouillon";
    const ids = liensBySeance.get(row.id as string) ?? [];

    if (!params.staff) {
      if (statut !== "publie") continue;
      if (!params.joueurId || !ids.includes(params.joueurId)) continue;
    }

    const axe = axeById.get(row.axe_id as string);
    const axe2 = row.axe2_id ? axeById.get(row.axe2_id as string) : undefined;
    seances.push({
      id: row.id as string,
      programmeId: row.programme_id as string,
      dateSeance: row.date_seance as string,
      heureDebut: formatTime(String(row.heure_debut ?? "")),
      dureeMinutes: Number(row.duree_minutes ?? 60),
      axeNom: axe?.nom ?? "Axe",
      axeEmoji: axe?.emoji ?? "•",
      axeCouleur: axe?.couleur ?? "#006233",
      axeCle: axe?.cle ?? "",
      axe2Nom: axe2?.nom ?? null,
      axe2Emoji: axe2?.emoji ?? null,
      terrainId: (row.terrain_id as string) ?? null,
      terrainNom: row.terrain_id ? terrainNom.get(row.terrain_id as string) ?? null : null,
      lieu: (row.lieu as string) ?? null,
      coachNom: row.coach_id ? coachNom.get(row.coach_id as string) ?? null : null,
      note: (row.note as string) ?? null,
      modifiee: Boolean(row.modifiee),
      annulee: Boolean(row.annulee),
      statutProgramme: statut,
      joueurs: ids
        .map((id) => joueurById.get(id))
        .filter((j): j is { id: string; prenom: string; nom: string } => Boolean(j)),
    });
  }

  return { ready: true, error: null, axes, seances };
}

export async function loadSemaineProgramme(params: {
  date: string;
  joueurId: string | null;
  staff: boolean;
}): Promise<V3ProgrammeLoad> {
  const days = v3WeekDates(params.date);
  return loadSeancesBetween({
    dateDebut: days[0]!,
    dateFin: days[6]!,
    joueurId: params.joueurId,
    staff: params.staff,
  });
}

export async function loadJourProgramme(params: {
  date: string;
  joueurId: string | null;
  staff: boolean;
}): Promise<V3ProgrammeLoad> {
  return loadSeancesBetween({
    dateDebut: params.date,
    dateFin: params.date,
    joueurId: params.joueurId,
    staff: params.staff,
  });
}
