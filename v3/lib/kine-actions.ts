"use server";

import { revalidatePath } from "next/cache";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { rangesOverlap, seanceRange } from "./creneau";
import { v3HeureInput } from "./format";
import type { KineBlessure, KineDossier, KineRdv, KineRdvInput, KineResult, KineSoin, KineStatutBlessure, KineStatutRdv } from "./kine-types";
import { kineAudit, kineNomsJoueurs, kinePeutEcrire, kinePeutLire } from "./kine.server";
import { v3LogError } from "./log";
import { notifyJoueurs } from "./notifications.server";

const REFUS = "Action réservée au kinésithérapeute habilité.";
const fail = (error: string, warnings: string[] = []): KineResult => ({ ok: false, error, warnings });
const BUCKET = "kine-docs";

function revalider() {
  revalidatePath("/v3/kine");
  revalidatePath("/v3/kine/suivi");
  revalidatePath("/v3/joueur/programme");
}

/** Rendez-vous d'un jour. */
export async function chargerPlanningKineAction(date: string): Promise<{ rdvs: KineRdv[]; error: string | null }> {
  if (!(await kinePeutLire("kine.planning"))) return { rdvs: [], error: "Accès refusé." };
  const supabase = await getSupabaseServerDataClient();
  const { data, error } = await supabase
    .from("app_kine_rdv")
    .select("id, joueur_id, date_rdv, heure_debut, duree_minutes, observation, statut")
    .eq("date_rdv", date)
    .order("heure_debut");
  if (error) {
    v3LogError("chargerPlanningKine", error);
    return { rdvs: [], error: "Planning indisponible." };
  }
  const noms = await kineNomsJoueurs((data ?? []).map((r) => r.joueur_id as string));
  return {
    error: null,
    rdvs: (data ?? []).map((r) => ({
      id: r.id as string,
      joueurId: r.joueur_id as string,
      joueurNom: noms.get(r.joueur_id as string) ?? "Joueur",
      dateRdv: r.date_rdv as string,
      heureDebut: String(r.heure_debut).slice(0, 5),
      dureeMinutes: Number(r.duree_minutes),
      observation: (r.observation as string | null) ?? null,
      statut: r.statut as KineStatutRdv,
    })),
  };
}

/** Alertes de conflit (jamais bloquantes) : autre soin du kiné, autre soin du joueur, séance sportive du joueur. */
async function alertes(input: KineRdvInput, excludeId: string | null): Promise<string[]> {
  const supabase = await getSupabaseServerDataClient();
  const msgs: string[] = [];
  const heure = v3HeureInput(input.heureDebut);
  const { debut, fin } = seanceRange(input.dateRdv, heure, input.dureeMinutes);
  const { data: rdvs } = await supabase
    .from("app_kine_rdv")
    .select("id, joueur_id, heure_debut, duree_minutes")
    .eq("date_rdv", input.dateRdv)
    .neq("statut", "annule");
  for (const r of rdvs ?? []) {
    if (r.id === excludeId) continue;
    const o = seanceRange(input.dateRdv, String(r.heure_debut).slice(0, 5), Number(r.duree_minutes));
    if (!rangesOverlap(debut, fin, o.debut, o.fin)) continue;
    msgs.push(
      r.joueur_id === input.joueurId
        ? "Ce joueur a déjà un soin sur ce créneau."
        : `Vous avez déjà un rendez-vous à ${String(r.heure_debut).slice(0, 5)} sur ce créneau.`
    );
  }
  const { data: liens } = await supabase.from("app_seance_joueurs").select("seance_id").eq("joueur_id", input.joueurId);
  const ids = (liens ?? []).map((l) => l.seance_id as string);
  if (ids.length) {
    const { data: seances } = await supabase
      .from("app_seances")
      .select("heure_debut, duree_minutes")
      .in("id", ids)
      .eq("date_seance", input.dateRdv)
      .eq("annulee", false);
    for (const s of seances ?? []) {
      const o = seanceRange(input.dateRdv, String(s.heure_debut).slice(0, 5), Number(s.duree_minutes ?? 60));
      if (rangesOverlap(debut, fin, o.debut, o.fin)) {
        msgs.push(`Le joueur a une séance sportive à ${String(s.heure_debut).slice(0, 5)} sur ce créneau (le programme du coach n'est pas modifié).`);
        break;
      }
    }
  }
  return [...new Set(msgs)];
}

export async function checkConflitsRdvAction(input: KineRdvInput): Promise<string[]> {
  if (!(await kinePeutLire("kine.planning")) || !input.joueurId || !input.dateRdv || !input.heureDebut) return [];
  try {
    return await alertes(input, input.id ?? null);
  } catch (e) {
    v3LogError("checkConflitsRdv", e instanceof Error ? e.message : String(e));
    return [];
  }
}

async function notifier(joueurId: string, type: "changement" | "annulation", titre: string, dateRdv: string, heure: string, duree: number) {
  const user = await getAuthUserFromServer();
  if (!user) return;
  // Aucune information médicale dans la notification : uniquement date, heure et durée.
  await notifyJoueurs({
    joueurIds: [joueurId],
    type,
    titre,
    corps: `Soin kiné le ${dateRdv} à ${heure} (${duree} min).`,
    envoyePar: user.id,
  });
}

export async function saveRdvAction(input: KineRdvInput): Promise<KineResult> {
  const user = await getAuthUserFromServer();
  if (!user) return fail("Non authentifié.");
  if (!(await kinePeutEcrire("kine.planning", input.id ? "modifier" : "ajouter"))) return fail(REFUS);
  if (!input.joueurId || !input.dateRdv || !input.heureDebut) return fail("Joueur, date et heure sont obligatoires.");
  const duree = Math.round(input.dureeMinutes);
  if (!Number.isFinite(duree) || duree < 5 || duree > 240) return fail("Durée invalide (5 à 240 minutes).");
  const heure = v3HeureInput(input.heureDebut);
  const warnings = await alertes({ ...input, heureDebut: heure, dureeMinutes: duree }, input.id ?? null);
  const supabase = await getSupabaseServerDataClient();
  const row = {
    joueur_id: input.joueurId,
    date_rdv: input.dateRdv,
    heure_debut: heure.length === 5 ? `${heure}:00` : heure,
    duree_minutes: duree,
    observation: input.observation?.trim() || null,
  };
  let id = input.id ?? null;
  if (id) {
    const { error } = await supabase.from("app_kine_rdv").update(row).eq("id", id);
    if (error) return fail("Enregistrement impossible.", warnings);
  } else {
    const { data, error } = await supabase.from("app_kine_rdv").insert(row).select("id").single();
    if (error || !data) {
      v3LogError("saveRdvKine", error ?? "vide");
      return fail("Enregistrement impossible.", warnings);
    }
    id = data.id as string;
  }
  await notifier(input.joueurId, "changement", input.id ? "Rendez-vous kiné modifié" : "Nouveau rendez-vous kiné", input.dateRdv, heure, duree);
  revalider();
  return { ok: true, error: null, warnings };
}

export async function statutRdvAction(id: string, statut: KineStatutRdv): Promise<KineResult> {
  if (!(await kinePeutEcrire("kine.planning", "modifier"))) return fail(REFUS);
  const supabase = await getSupabaseServerDataClient();
  const { data: avant } = await supabase.from("app_kine_rdv").select("joueur_id, date_rdv, heure_debut, duree_minutes").eq("id", id).maybeSingle();
  const { error } = await supabase.from("app_kine_rdv").update({ statut }).eq("id", id);
  if (error) return fail("Mise à jour impossible.");
  if (statut === "annule" && avant) {
    await notifier(avant.joueur_id as string, "annulation", "Rendez-vous kiné annulé", avant.date_rdv as string, String(avant.heure_debut).slice(0, 5), Number(avant.duree_minutes));
  }
  revalider();
  return { ok: true, error: null, warnings: [] };
}

/** Dossier d'un joueur (lecture tracée). */
export async function chargerDossierAction(joueurId: string): Promise<{ dossier: KineDossier; error: string | null }> {
  const vide: KineDossier = { blessures: [], soins: [] };
  if (!(await kinePeutLire("kine.dossiers"))) return { dossier: vide, error: "Accès refusé." };
  const supabase = await getSupabaseServerDataClient();
  const [b, s] = await Promise.all([
    supabase.from("app_kine_blessures").select("id, date_blessure, zone, description, statut, document_path").eq("joueur_id", joueurId).order("date_blessure", { ascending: false }),
    supabase.from("app_kine_soins").select("id, blessure_id, date_soin, traitement, observations, document_path").eq("joueur_id", joueurId).order("date_soin", { ascending: false }).order("created_at", { ascending: false }),
  ]);
  if (b.error || s.error) {
    v3LogError("chargerDossierKine", b.error ?? s.error ?? "");
    return { dossier: vide, error: "Dossier indisponible." };
  }
  await kineAudit("lecture", "dossier", null, joueurId);
  return {
    error: null,
    dossier: {
      blessures: (b.data ?? []).map((r): KineBlessure => ({
        id: r.id as string, dateBlessure: r.date_blessure as string, zone: r.zone as string,
        description: (r.description as string | null) ?? null, statut: r.statut as KineStatutBlessure, documentPath: (r.document_path as string | null) ?? null,
      })),
      soins: (s.data ?? []).map((r): KineSoin => ({
        id: r.id as string, blessureId: (r.blessure_id as string | null) ?? null, dateSoin: r.date_soin as string,
        traitement: r.traitement as string, observations: (r.observations as string | null) ?? null, documentPath: (r.document_path as string | null) ?? null,
      })),
    },
  };
}

const TYPES_DOC = ["application/pdf", "image/jpeg", "image/png"];

async function televerser(joueurId: string, file: File | null): Promise<{ path: string | null; error: string | null }> {
  if (!file || !file.size) return { path: null, error: null };
  if (file.size > 10 * 1024 * 1024) return { path: null, error: "Document trop volumineux (10 Mo maximum)." };
  if (!TYPES_DOC.includes(file.type)) return { path: null, error: "Format accepté : PDF, JPG ou PNG." };
  const supabase = await getSupabaseServerDataClient();
  const nom = file.name.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 80);
  const path = `${joueurId}/${crypto.randomUUID()}-${nom}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) {
    v3LogError("kine upload", error.message);
    return { path: null, error: "Envoi du document impossible." };
  }
  await kineAudit("document_ajout", "document", null, joueurId);
  return { path, error: null };
}

export async function saveBlessureAction(form: FormData): Promise<KineResult> {
  if (!(await kinePeutEcrire("kine.dossiers", "ajouter"))) return fail(REFUS);
  const joueurId = String(form.get("joueurId") ?? "");
  const zone = String(form.get("zone") ?? "").trim();
  const date = String(form.get("dateBlessure") ?? "");
  if (!joueurId || !zone || !date) return fail("Joueur, date et zone sont obligatoires.");
  const up = await televerser(joueurId, form.get("document") as File | null);
  if (up.error) return fail(up.error);
  const supabase = await getSupabaseServerDataClient();
  const { error } = await supabase.from("app_kine_blessures").insert({
    joueur_id: joueurId, date_blessure: date, zone,
    description: String(form.get("description") ?? "").trim() || null, document_path: up.path,
  });
  if (error) return fail("Enregistrement impossible.");
  revalider();
  return { ok: true, error: null, warnings: [] };
}

export async function statutBlessureAction(id: string, statut: KineStatutBlessure): Promise<KineResult> {
  if (!(await kinePeutEcrire("kine.dossiers", "modifier"))) return fail(REFUS);
  const supabase = await getSupabaseServerDataClient();
  const { error } = await supabase.from("app_kine_blessures").update({ statut }).eq("id", id);
  if (error) return fail("Mise à jour impossible.");
  revalider();
  return { ok: true, error: null, warnings: [] };
}

/** Séance de traitement : rattachée à une blessure, ou soin sans blessure particulière (blessureId vide). */
export async function saveSoinAction(form: FormData): Promise<KineResult> {
  if (!(await kinePeutEcrire("kine.dossiers", "ajouter"))) return fail(REFUS);
  const joueurId = String(form.get("joueurId") ?? "");
  const traitement = String(form.get("traitement") ?? "").trim();
  const date = String(form.get("dateSoin") ?? "");
  if (!joueurId || !traitement || !date) return fail("Joueur, date et traitement sont obligatoires.");
  const up = await televerser(joueurId, form.get("document") as File | null);
  if (up.error) return fail(up.error);
  const supabase = await getSupabaseServerDataClient();
  const { error } = await supabase.from("app_kine_soins").insert({
    joueur_id: joueurId, blessure_id: String(form.get("blessureId") ?? "") || null, date_soin: date, traitement,
    observations: String(form.get("observations") ?? "").trim() || null, document_path: up.path,
  });
  if (error) return fail("Enregistrement impossible.");
  revalider();
  return { ok: true, error: null, warnings: [] };
}

/** Lien temporaire (2 min) vers un document : lecture tracée, permission du dossier exigée. */
export async function urlDocumentKineAction(path: string, joueurId: string): Promise<{ url: string | null; error: string | null }> {
  if (!(await kinePeutLire("kine.dossiers"))) return { url: null, error: "Accès refusé." };
  if (!path.startsWith(`${joueurId}/`)) return { url: null, error: "Document introuvable." };
  const supabase = await getSupabaseServerDataClient();
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 120);
  if (error || !data) return { url: null, error: "Document indisponible." };
  await kineAudit("document_lecture", "document", null, joueurId);
  return { url: data.signedUrl, error: null };
}
