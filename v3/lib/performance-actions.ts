"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { v3IsoJour } from "./performance-types";
import { v3LogError } from "./log";
import { v3GetUser } from "./session.server";
import { v3RefusSi } from "./acces.server";
import { whoopConfigure, whoopDeconnecter, whoopLienConnexion, whoopSync } from "./whoop.server";

export type V3PerfResult = { ok: boolean; error: string | null; url?: string | null; info?: string | null };

const PATH = "/v3/performance";

/** Contrôle serveur des permissions (rubrique + action). */
async function exiger(code: string, action: "ajouter" | "modifier" | "supprimer"): Promise<V3PerfResult | null> {
  const refus = await v3RefusSi(code, action);
  return refus ? { ok: false, error: refus } : null;
}

const note = (v: unknown, min: number, max: number): number | null => {
  if (v === "" || v == null) return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

export type V3PerfSuiviInput = {
  joueurId: string;
  date: string;
  poidsKg: string;
  fatigue: string;
  sommeilRessenti: string;
  douleurs: string;
  douleursZone: string;
  motivation: string;
  dureeMin: string;
  rpe: string;
  observations: string;
  recommandations: string;
};

/** Saisie staff (préparateur physique / entraîneur). Charge = durée × RPE (calculée en base). */
export async function saveSuiviAction(input: V3PerfSuiviInput): Promise<V3PerfResult> {
  const denied = await exiger("performance", "ajouter");
  if (denied) return denied;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { ok: false, error: "Date invalide." };
  const user = await v3GetUser();
  const poids = input.poidsKg === "" ? null : Number(String(input.poidsKg).replace(",", "."));
  const duree = input.dureeMin === "" ? null : Math.round(Number(input.dureeMin));
  const row = {
    joueur_id: input.joueurId,
    date: input.date,
    poids_kg: poids != null && Number.isFinite(poids) && poids > 20 && poids < 200 ? poids : null,
    fatigue: note(input.fatigue, 1, 10),
    sommeil_ressenti: note(input.sommeilRessenti, 1, 10),
    douleurs: note(input.douleurs, 0, 10),
    douleurs_zone: input.douleursZone.trim() || null,
    motivation: note(input.motivation, 1, 10),
    duree_min: duree != null && Number.isFinite(duree) && duree >= 0 && duree < 600 ? duree : null,
    rpe: note(input.rpe, 1, 10),
    observations: input.observations.trim() || null,
    recommandations: input.recommandations.trim() || null,
    saisi_par: user?.id ?? null,
  };
  const vide = Object.entries(row).every(
    ([k, v]) => ["joueur_id", "date", "saisi_par"].includes(k) || v == null,
  );
  if (vide) return { ok: false, error: "Renseigne au moins une donnée." };
  const sb = await getSupabaseServerDataClient();
  const { error } = await sb.from("app_perf_suivi").insert(row);
  if (error) return { ok: false, error: error.message };
  revalidatePath(PATH);
  return { ok: true, error: null };
}

export async function deleteSuiviAction(id: string): Promise<V3PerfResult> {
  const denied = await exiger("performance", "supprimer");
  if (denied) return denied;
  const sb = await getSupabaseServerDataClient();
  const { error } = await sb.from("app_perf_suivi").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath(PATH);
  return { ok: true, error: null };
}

export async function ajouterAuSuiviAction(joueurId: string): Promise<V3PerfResult> {
  const denied = await exiger("performance.whoop", "modifier");
  if (denied) return denied;
  const sb = await getSupabaseServerDataClient();
  const { error } = await sb.from("app_perf_connexions").upsert({ joueur_id: joueurId }, { onConflict: "joueur_id" });
  if (error) return { ok: false, error: error.message };
  revalidatePath(PATH);
  return { ok: true, error: null };
}

export async function retirerDuSuiviAction(joueurId: string): Promise<V3PerfResult> {
  const denied = await exiger("performance.whoop", "modifier");
  if (denied) return denied;
  const sb = await getSupabaseServerDataClient();
  const { data } = await sb.from("app_perf_connexions").select("statut").eq("joueur_id", joueurId).maybeSingle();
  if (data?.statut === "connecte") return { ok: false, error: "Déconnecte d’abord WHOOP." };
  const { error } = await sb.from("app_perf_connexions").delete().eq("joueur_id", joueurId);
  if (error) return { ok: false, error: error.message };
  revalidatePath(PATH);
  return { ok: true, error: null };
}

/** Consentement du joueur (et autorisation parentale si mineur) — préalable à la connexion WHOOP. */
export async function consentementAction(joueurId: string, consent: boolean, parental: boolean): Promise<V3PerfResult> {
  const denied = await exiger("performance.whoop", "modifier");
  if (denied) return denied;
  const user = await v3GetUser();
  const sb = await getSupabaseServerDataClient();
  const { error } = await sb
    .from("app_perf_connexions")
    .update({
      consentement_at: consent ? new Date().toISOString() : null,
      consentement_par: consent ? user?.id ?? null : null,
      autorisation_parentale: parental,
      updated_at: new Date().toISOString(),
    })
    .eq("joueur_id", joueurId);
  if (error) return { ok: false, error: error.message };
  revalidatePath(PATH);
  return { ok: true, error: null };
}

export async function lienWhoopAction(joueurId: string): Promise<V3PerfResult> {
  const denied = await exiger("performance.whoop", "modifier");
  if (denied) return denied;
  if (!whoopConfigure()) {
    return { ok: false, error: "Identifiants WHOOP pas encore configurés (voir Connexions WHOOP)." };
  }
  const sb = await getSupabaseServerDataClient();
  const { data: cx } = await sb.from("app_perf_connexions").select("consentement_at, autorisation_parentale").eq("joueur_id", joueurId).maybeSingle();
  const { data: j } = await sb.from("joueurs").select("date_naissance").eq("id", joueurId).maybeSingle();
  if (!cx?.consentement_at) return { ok: false, error: "Enregistre d’abord le consentement du joueur." };
  if (j?.date_naissance) {
    const d = new Date(String(j.date_naissance));
    const age = (Date.now() - d.getTime()) / (365.25 * 86400_000);
    if (age < 18 && !cx.autorisation_parentale) {
      return { ok: false, error: "Joueur mineur : l’autorisation parentale est obligatoire." };
    }
  }
  try {
    const user = await v3GetUser();
    const url = await whoopLienConnexion(joueurId, user?.id ?? null);
    revalidatePath(PATH);
    return { ok: true, error: null, url };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function syncWhoopAction(joueurId: string | null, historique = false): Promise<V3PerfResult> {
  const denied = await exiger("performance", "modifier");
  if (denied) return denied;
  if (!whoopConfigure()) return { ok: false, error: "Identifiants WHOOP pas encore configurés." };
  const sb = await getSupabaseServerDataClient();
  let q = sb.from("app_perf_connexions").select("joueur_id").eq("statut", "connecte");
  if (joueurId) q = q.eq("joueur_id", joueurId);
  const { data } = await q;
  const ids = (data ?? []).map((r) => r.joueur_id as string);
  if (!ids.length) return { ok: false, error: "Aucun joueur connecté à WHOOP." };
  let jours = 0;
  const erreurs: string[] = [];
  for (const id of ids) {
    try {
      const r = await whoopSync(id, historique ? 365 : 14);
      jours += r.jours;
    } catch (e) {
      erreurs.push(e instanceof Error ? e.message : String(e));
    }
  }
  revalidatePath(PATH);
  if (erreurs.length === ids.length) return { ok: false, error: erreurs[0] ?? "Synchronisation impossible." };
  return { ok: true, error: null, info: `${jours} jour(s) synchronisé(s)${erreurs.length ? `, ${erreurs.length} erreur(s)` : ""}.` };
}

export async function deconnecterWhoopAction(joueurId: string): Promise<V3PerfResult> {
  const denied = await exiger("performance.whoop", "modifier");
  if (denied) return denied;
  try {
    await whoopDeconnecter(joueurId);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  revalidatePath(PATH);
  return { ok: true, error: null };
}

// ---------- Mode démonstration (données fictives, source = 'demo', jamais mélangées au réel) ----------
function alea(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export async function modeDemoAction(actif: boolean): Promise<V3PerfResult> {
  const denied = await exiger("performance.whoop", "modifier");
  if (denied) return denied;
  const admin = createSupabaseAdminClient();
  if (!admin) return { ok: false, error: "Clé serveur Supabase manquante." };
  const sb = await getSupabaseServerDataClient();
  await admin.from("app_perf_jours").delete().eq("source", "demo");
  await admin.from("app_perf_activites").delete().eq("source", "demo");
  if (actif) {
    const { data: cx } = await sb.from("app_perf_connexions").select("joueur_id");
    const ids = (cx ?? []).map((r) => r.joueur_id as string);
    const jours: Record<string, unknown>[] = [];
    const acts: Record<string, unknown>[] = [];
    const sports = ["Tennis", "Musculation", "Course", "Mobilité"];
    ids.forEach((id, idx) => {
      const r = alea(idx * 7919 + 17);
      const hrvBase = 55 + r() * 45;
      const rhrBase = 46 + r() * 10;
      for (let k = 60; k >= 0; k--) {
        const d = new Date();
        d.setDate(d.getDate() - k);
        const date = v3IsoJour(d);
        const forme = r();
        const rec = Math.round(Math.min(99, Math.max(8, 25 + forme * 75 + (r() - 0.5) * 20)));
        jours.push({
          joueur_id: id,
          date,
          source: "demo",
          recovery_score: rec,
          hrv_ms: Math.round(hrvBase * (0.75 + forme * 0.5) * 10) / 10,
          rhr: Math.round(rhrBase + (1 - forme) * 8),
          spo2: Math.round((95 + r() * 3) * 10) / 10,
          skin_temp: Math.round((33.4 + r() * 1.2) * 100) / 100,
          sleep_min: Math.round(330 + r() * 180),
          sleep_perf: Math.round(60 + r() * 38),
          sleep_debt_min: Math.round(r() * 90),
          resp_rate: Math.round((14 + r() * 3) * 10) / 10,
          strain: Math.round((8 + r() * 11) * 10) / 10,
          calories: Math.round(2200 + r() * 1400),
        });
        if (r() > 0.35) {
          const debut = new Date(d);
          debut.setHours(10, 0, 0, 0);
          acts.push({
            joueur_id: id,
            source: "demo",
            whoop_id: `demo-${id}-${date}`,
            debut: debut.toISOString(),
            fin: new Date(debut.getTime() + (60 + Math.round(r() * 60)) * 60000).toISOString(),
            sport: sports[Math.floor(r() * sports.length)],
            strain: Math.round((8 + r() * 8) * 10) / 10,
            calories: Math.round(350 + r() * 600),
            fc_moy: Math.round(120 + r() * 35),
            fc_max: Math.round(165 + r() * 25),
          });
        }
      }
    });
    for (let i = 0; i < jours.length; i += 500) {
      const { error } = await admin.from("app_perf_jours").insert(jours.slice(i, i + 500));
      if (error) {
        v3LogError("demo jours", error.message);
        return { ok: false, error: error.message };
      }
    }
    for (let i = 0; i < acts.length; i += 500) {
      const { error } = await admin.from("app_perf_activites").insert(acts.slice(i, i + 500));
      if (error) v3LogError("demo activites", error.message);
    }
  }
  const { error } = await sb.from("app_perf_config").update({ mode_demo: actif, updated_at: new Date().toISOString() }).eq("id", 1);
  if (error) return { ok: false, error: error.message };
  revalidatePath(PATH);
  return { ok: true, error: null };
}
