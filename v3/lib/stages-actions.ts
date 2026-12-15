"use server";

import { revalidatePath } from "next/cache";
import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { v3LogError } from "./log";
import { v3RefusSi } from "./acces.server";
import { v3ResynchroniserStage } from "./stage-planif-actions";
import type { V3PartStatut, V3StageSexe, V3StageStatut, V3StageType, V3StaffRole } from "./stages-types";

export type V3StageResult = { ok: boolean; error: string | null; id?: string; avertissement?: string | null };

export type V3StageInput = {
  id?: string | null;
  intitule: string;
  categorie: string | null;
  sexe: V3StageSexe;
  type: V3StageType;
  dateDebut: string;
  dateFin: string;
  lieu: string | null;
  objectif: string | null;
  responsableId: string | null;
  statut: V3StageStatut;
  effectifAnnonce: number | null;
  hebergement: string | null;
  restauration: string | null;
  transport: string | null;
  materiel: string | null;
  autresBesoins: string | null;
  notes: string | null;
  participantIds: string[];
  staff: { entraineurId: string; role: V3StaffRole }[];
};

const PATH = "/v3/stages";
const txt = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

/** Contrôle serveur des permissions de la rubrique Stages. */
async function exigerAdmin(action: "ajouter" | "modifier" | "supprimer"): Promise<V3StageResult | null> {
  const refus = await v3RefusSi("stages", action);
  return refus ? { ok: false, error: refus } : null;
}

export async function saveStageAction(input: V3StageInput): Promise<V3StageResult> {
  const refus = await exigerAdmin(input.id ? "modifier" : "ajouter");
  if (refus) return refus;
  if (!txt(input.intitule)) return { ok: false, error: "Intitulé obligatoire." };
  if (!input.dateDebut || !input.dateFin || input.dateFin < input.dateDebut) return { ok: false, error: "Dates invalides." };
  const db = await getSupabaseServerDataClient();
  const row = {
    intitule: input.intitule.trim(),
    categorie: txt(input.categorie),
    sexe: input.sexe,
    type_stage: input.type,
    date_debut: input.dateDebut,
    date_fin: input.dateFin,
    lieu: txt(input.lieu),
    objectif: txt(input.objectif),
    responsable_id: input.responsableId || null,
    statut: input.statut,
    effectif_annonce: input.effectifAnnonce != null && input.effectifAnnonce >= 0 ? Math.round(input.effectifAnnonce) : null,
    hebergement: txt(input.hebergement),
    restauration: txt(input.restauration),
    transport: txt(input.transport),
    materiel: txt(input.materiel),
    autres_besoins: txt(input.autresBesoins),
    notes: txt(input.notes),
    updated_at: new Date().toISOString(),
  };
  let id = input.id ?? null;
  let statutAvant: string | null = null;
  if (id) {
    const { data: avant } = await db.from("app_stages").select("statut").eq("id", id).maybeSingle();
    statutAvant = (avant?.statut as string) ?? null;
    const { error } = await db.from("app_stages").update(row).eq("id", id);
    if (error) return { ok: false, error: error.message };
  } else {
    const { data, error } = await db.from("app_stages").insert({ ...row, source: "Saisie application" }).select("id").single();
    if (error || !data) return { ok: false, error: error?.message ?? "Création impossible." };
    id = data.id as string;
  }

  // Participants : on garde statut/observations des existants, on ajoute/retire le reste.
  const { data: exist } = await db.from("app_stage_participants").select("joueur_id").eq("stage_id", id);
  const avant = new Set((exist ?? []).map((p) => p.joueur_id as string));
  const voulus = new Set(input.participantIds);
  const aRetirer = [...avant].filter((j) => !voulus.has(j));
  const aAjouter = [...voulus].filter((j) => !avant.has(j));
  if (aRetirer.length) await db.from("app_stage_participants").delete().eq("stage_id", id).in("joueur_id", aRetirer);
  if (aAjouter.length) {
    const { error } = await db
      .from("app_stage_participants")
      .insert(aAjouter.map((joueur_id) => ({ stage_id: id, joueur_id, statut_participation: "convoque" })));
    if (error) v3LogError("stage participants", error);
  }

  // Staff (entraîneurs de la base) : remplacé ; les encadrants en nom libre sont conservés.
  await db.from("app_stage_staff").delete().eq("stage_id", id).not("entraineur_id", "is", null);
  if (input.staff.length) {
    const vus = new Set<string>();
    const rows = input.staff
      .filter((s) => s.entraineurId && !vus.has(`${s.entraineurId}|${s.role}`) && vus.add(`${s.entraineurId}|${s.role}`))
      .map((s) => ({ stage_id: id, entraineur_id: s.entraineurId, role: s.role }));
    const { error } = await db.from("app_stage_staff").insert(rows);
    if (error) v3LogError("stage staff", error);
  }

  // Une seule source : les séances du stage suivent ses dates, participants et statut.
  const avertissement = input.id ? await v3ResynchroniserStage(id, statutAvant, input.statut) : null;

  revalidatePath(PATH);
  revalidatePath("/v3/programme");
  revalidatePath("/v3/terrains");
  return { ok: true, error: null, id, avertissement };
}

export async function statutParticipationAction(stageId: string, joueurId: string, statut: V3PartStatut): Promise<V3StageResult> {
  const refus = await exigerAdmin("modifier");
  if (refus) return refus;
  const db = await getSupabaseServerDataClient();
  const { error } = await db
    .from("app_stage_participants")
    .update({ statut_participation: statut })
    .eq("stage_id", stageId)
    .eq("joueur_id", joueurId);
  if (error) return { ok: false, error: error.message };
  revalidatePath(PATH);
  return { ok: true, error: null };
}

export async function supprimerStageAction(stageId: string): Promise<V3StageResult> {
  const refus = await exigerAdmin("supprimer");
  if (refus) return refus;
  const db = await getSupabaseServerDataClient();
  // Les séances générées par la planification libèrent leurs terrains ; les séances historiques et séjours liés sont conservés.
  const lib = await db.from("app_seances").delete().eq("stage_id", stageId).eq("stage_planif", true);
  if (lib.error) return { ok: false, error: lib.error.message };
  const { error } = await db.from("app_stages").delete().eq("id", stageId);
  if (error) return { ok: false, error: error.message };
  revalidatePath(PATH);
  return { ok: true, error: null };
}
