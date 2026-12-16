import "server-only";

import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { v3NomComplet, v3NomCourt, v3WeekDates } from "./format";
import { loadCatalogueCoachs, loadCatalogueJoueurs } from "./catalogue.server";
import { v3NomLieu } from "./lieux";
import { v3LogError } from "./log";
import type {
  V3AxeRow,
  V3GroupeRecent,
  V3Personne,
  V3ProgrammeLoad,
  V3ProgrammeSemaine,
  V3SeanceView,
} from "./programme-types";

export type { V3AxeRow, V3Personne, V3ProgrammeLoad, V3ProgrammeSemaine, V3SeanceView } from "./programme-types";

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
    v3LogError("app_axes", error);
    return [];
  }
  return (data ?? []) as V3AxeRow[];
}

async function loadSeancesBetween(params: {
  dateDebut: string;
  dateFin: string;
  joueurId: string | null;
  staff: boolean;
  lecteur?: boolean;
}): Promise<V3ProgrammeLoad> {
  const empty: V3ProgrammeLoad = {
    ready: false,
    error: null,
    axes: [],
    seances: [],
    programme: null,
    joueurs: [],
    coachs: [],
    groupesRecents: [],
  };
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
        programme: null,
        joueurs: [],
        coachs: [],
        groupesRecents: [],
      };
    }
  }

  const { data: programmeRow, error: programmeError } = await supabase
    .from("app_programmes")
    .select("id, titre, statut, date_debut, date_fin")
    .eq("date_debut", params.dateDebut)
    .eq("date_fin", params.dateFin)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (programmeError) v3LogError("app_programmes", programmeError);

  const programme: V3ProgrammeSemaine | null = programmeRow
    ? {
        id: programmeRow.id as string,
        titre: (programmeRow.titre as string) ?? "",
        statut: (programmeRow.statut as string) ?? "brouillon",
        dateDebut: programmeRow.date_debut as string,
        dateFin: programmeRow.date_fin as string,
      }
    : null;

  const [catalogueJoueurs, catalogueCoachs] = await Promise.all([
    loadCatalogueJoueurs(),
    loadCatalogueCoachs(),
  ]);

  let query = supabase
    .from("app_seances")
    .select(
      "id, programme_id, date_seance, heure_debut, duree_minutes, axe_id, axe2_id, terrain_id, lieu, coach_id, coach2_id, note, modifiee, annulee, stage_id, stage_planif"
    )
    .gte("date_seance", params.dateDebut)
    .lte("date_seance", params.dateFin)
    .order("date_seance")
    .order("heure_debut");
  if (!params.staff) {
    query = query.eq("annulee", false);
  }

  const { data: seanceRows, error: seanceError } = await query;
  if (seanceError) {
    v3LogError("app_seances", seanceError);
    return {
      ready: false,
      error: isMissingRelation(seanceError.message)
        ? "Tables app_* absentes. Appliquez supabase/migrations/065_app_cne_planning_phase1.sql dans Supabase."
        : seanceError.message,
      axes,
      seances: [],
      programme,
      joueurs: catalogueJoueurs,
      coachs: catalogueCoachs,
      groupesRecents: [],
    };
  }

  const rows = seanceRows ?? [];
  const programmeIds = [...new Set(rows.map((r) => r.programme_id as string))];
  const seanceIds = rows.map((r) => r.id as string);

  const [{ data: programmes }, { data: liens }, { data: terrains }, { data: coachRowsSeance }] =
    await Promise.all([
      programmeIds.length
        ? supabase.from("app_programmes").select("id, statut").in("id", programmeIds)
        : Promise.resolve({ data: [] as { id: string; statut: string }[] }),
      seanceIds.length
        ? supabase.from("app_seance_joueurs").select("seance_id, joueur_id").in("seance_id", seanceIds)
        : Promise.resolve({ data: [] as { seance_id: string; joueur_id: string }[] }),
      supabase.from("infrastructures").select("id, nom, surface"),
      supabase.from("entraineurs").select("id, prenom, nom"),
    ]);

  const statutByProgramme = new Map((programmes ?? []).map((p) => [p.id, p.statut]));
  const terrainNom = new Map((terrains ?? []).map((t) => [t.id as string, t.nom as string]));
  const terrainSurface = new Map((terrains ?? []).map((t) => [t.id as string, (t.surface as string) ?? null]));
  const coachNom = new Map(
    (coachRowsSeance ?? []).map((c) => [c.id as string, v3NomComplet(c.prenom ?? "", c.nom ?? "")])
  );
  const axeById = new Map(axes.map((a) => [a.id, a]));

  const joueurIds = [...new Set((liens ?? []).map((l) => l.joueur_id))];
  const { data: joueurRowsSeance } = joueurIds.length
    ? await supabase.from("joueurs").select("id, prenom, nom").in("id", joueurIds)
    : { data: [] as { id: string; prenom: string; nom: string }[] };
  const joueurById = new Map((joueurRowsSeance ?? []).map((j) => [j.id, j]));
  const stageIds = [...new Set(rows.map((r) => r.stage_id as string | null).filter((x): x is string => Boolean(x)))];
  const { data: stageRows } = stageIds.length
    ? await supabase.from("app_stages").select("id, intitule, categorie").in("id", stageIds)
    : { data: [] as { id: string; intitule: string; categorie: string | null }[] };
  const stageById = new Map((stageRows ?? []).map((st) => [st.id as string, st as { id: string; intitule: string; categorie: string | null }]));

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
      if (!params.lecteur && (!params.joueurId || !ids.includes(params.joueurId))) continue;
    }

    const axe = axeById.get(row.axe_id as string);
    const axe2 = row.axe2_id ? axeById.get(row.axe2_id as string) : undefined;
    seances.push({
      id: row.id as string,
      programmeId: row.programme_id as string,
      dateSeance: row.date_seance as string,
      heureDebut: formatTime(String(row.heure_debut ?? "")),
      dureeMinutes: Number(row.duree_minutes ?? 60),
      axeId: row.axe_id as string,
      axe2Id: (row.axe2_id as string) ?? null,
      axeNom: axe?.nom ?? "Axe",
      axeEmoji: axe?.emoji ?? "•",
      axeCouleur: axe?.couleur ?? "#006233",
      axeCle: axe?.cle ?? "",
      lieuRequis: Boolean(axe?.lieu_requis),
      axe2Nom: axe2?.nom ?? null,
      axe2Emoji: axe2?.emoji ?? null,
      terrainId: (row.terrain_id as string) ?? null,
      terrainNom: row.terrain_id
        ? v3NomLieu(
            row.terrain_id as string,
            terrainNom.get(row.terrain_id as string) ?? null,
            terrainSurface.get(row.terrain_id as string) ?? null
          )
        : null,
      lieu: (row.lieu as string) ?? null,
      coachId: (row.coach_id as string) ?? null,
      coachNom:
        [row.coach_id, row.coach2_id]
          .map((id) => (id ? coachNom.get(id as string) ?? null : null))
          .filter((n): n is string => Boolean(n))
          .join(" + ") || null,
      coach2Id: (row.coach2_id as string) ?? null,
      coach2Nom: row.coach2_id ? coachNom.get(row.coach2_id as string) ?? null : null,
      note: (row.note as string) ?? null,
      modifiee: Boolean(row.modifiee),
      annulee: Boolean(row.annulee),
      statutProgramme: statut,
      joueurs: ids
        .map((id) => joueurById.get(id))
        .filter((j): j is { id: string; prenom: string; nom: string } => Boolean(j)),
      stageId: (row.stage_id as string) ?? null,
      stageNom: row.stage_id ? stageById.get(row.stage_id as string)?.intitule ?? "Stage" : null,
      stageCategorie: row.stage_id ? stageById.get(row.stage_id as string)?.categorie ?? null : null,
      stagePlanif: Boolean(row.stage_planif),
    });
  }

  const groupesRecents = params.staff
    ? await loadGroupesRecents(catalogueJoueurs)
    : groupesDepuisSeances(seances);

  return {
    ready: true,
    error: null,
    axes,
    seances,
    programme,
    joueurs: catalogueJoueurs,
    coachs: catalogueCoachs,
    groupesRecents,
  };
}

function groupesDepuisSeances(seances: V3SeanceView[]): V3GroupeRecent[] {
  const seen = new Set<string>();
  const groupes: V3GroupeRecent[] = [];
  const ordered = [...seances].sort((a, b) => {
    if (a.dateSeance !== b.dateSeance) return b.dateSeance.localeCompare(a.dateSeance);
    return b.heureDebut.localeCompare(a.heureDebut);
  });
  for (const seance of ordered) {
    if (seance.annulee || seance.joueurs.length < 2) continue;
    const ids = [...seance.joueurs.map((j) => j.id)].sort();
    const key = ids.join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    groupes.push({
      joueurIds: ids,
      label: seance.joueurs.map((j) => v3NomCourt(j.prenom, j.nom)).join(" · "),
    });
    if (groupes.length >= 5) break;
  }
  return groupes;
}

async function loadGroupesRecents(catalogue: V3Personne[]): Promise<V3GroupeRecent[]> {
  const supabase = await getSupabaseServerDataClient();
  const { data: rows, error } = await supabase
    .from("app_seances")
    .select("id, date_seance, heure_debut")
    .eq("annulee", false)
    .order("date_seance", { ascending: false })
    .order("heure_debut", { ascending: false })
    .limit(40);
  if (error) {
    v3LogError("groupes recents app_seances", error);
    return [];
  }
  const ids = (rows ?? []).map((r) => r.id as string);
  if (!ids.length) return [];
  const { data: liens, error: lienError } = await supabase
    .from("app_seance_joueurs")
    .select("seance_id, joueur_id")
    .in("seance_id", ids);
  if (lienError) {
    v3LogError("groupes recents app_seance_joueurs", lienError);
    return [];
  }
  const bySeance = new Map<string, string[]>();
  for (const lien of liens ?? []) {
    const list = bySeance.get(lien.seance_id as string) ?? [];
    list.push(lien.joueur_id as string);
    bySeance.set(lien.seance_id as string, list);
  }
  const nomById = new Map(catalogue.map((j) => [j.id, v3NomCourt(j.prenom, j.nom)]));
  const seen = new Set<string>();
  const groupes: V3GroupeRecent[] = [];
  for (const row of rows ?? []) {
    const joueurIds = [...new Set(bySeance.get(row.id as string) ?? [])].sort();
    if (joueurIds.length < 2) continue;
    const key = joueurIds.join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    groupes.push({
      joueurIds,
      label: joueurIds.map((id) => nomById.get(id) ?? "Joueur").join(" · "),
    });
    if (groupes.length >= 5) break;
  }
  return groupes;
}

export async function loadSemaineProgramme(params: {
  date: string;
  joueurId: string | null;
  staff: boolean;
  lecteur?: boolean;
}): Promise<V3ProgrammeLoad> {
  const days = v3WeekDates(params.date);
  return loadSeancesBetween({
    dateDebut: days[0]!,
    dateFin: days[6]!,
    joueurId: params.joueurId,
    staff: params.staff,
    lecteur: params.lecteur,
  });
}

export async function loadJourProgramme(params: {
  date: string;
  joueurId: string | null;
  staff: boolean;
  lecteur?: boolean;
}): Promise<V3ProgrammeLoad> {
  return loadSeancesBetween({
    dateDebut: params.date,
    dateFin: params.date,
    joueurId: params.joueurId,
    staff: params.staff,
    lecteur: params.lecteur,
  });
}
