import "server-only";
import { v3NomComplet } from "./format";

import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  V3_PERF_SEUILS_DEFAUT,
  v3IsoJour,
  type V3PerfActivite,
  type V3PerfConnexion,
  type V3PerfJour,
  type V3PerfJoueur,
  type V3PerfLoad,
  type V3PerfSeuils,
  type V3PerfSuivi,
} from "./performance-types";
import { v3LogError } from "./log";
import { whoopConfigure, whoopRedirectUri, whoopWebhookUrl } from "./whoop.server";

type Row = Record<string, unknown>;
const num = (v: unknown): number | null => (v == null || v === "" ? null : Number(v));
const str = (v: unknown): string | null => (v == null || v === "" ? null : String(v));

function nomComplet(r: Row): string {
  return v3NomComplet(String(r.prenom ?? ""), String(r.nom ?? ""));
}

function estMineur(dateNaissance: unknown): boolean {
  if (!dateNaissance) return false;
  const d = new Date(String(dateNaissance));
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  if (now < new Date(now.getFullYear(), d.getMonth(), d.getDate())) age -= 1;
  return age < 18;
}

function vide(error: string | null): V3PerfLoad {
  return {
    ready: false,
    error,
    modeDemo: false,
    whoopConfigure: whoopConfigure(),
    redirectUri: whoopRedirectUri(),
    webhookUrl: whoopWebhookUrl(),
    seuils: V3_PERF_SEUILS_DEFAUT,
    joueurs: [],
    connexions: [],
    jours: [],
    activites: [],
    suivi: [],
    autresJoueurs: [],
  };
}

/** Charge la rubrique Performance. `seulJoueurId` : compte joueur (ne voit que ses données). */
export async function loadPerformance(opts: { seulJoueurId?: string | null; admin?: boolean } = {}): Promise<V3PerfLoad> {
  if (!isSupabaseConfigured()) return vide("Supabase non configuré.");
  try {
    const sb = await getSupabaseServerDataClient();
    const depuis = new Date();
    depuis.setDate(depuis.getDate() - 400);
    const depuisIso = v3IsoJour(depuis);

    const { data: cfg } = await sb.from("app_perf_config").select("mode_demo, seuils").eq("id", 1).maybeSingle();
    const modeDemo = Boolean(cfg?.mode_demo);
    const seuils: V3PerfSeuils = { ...V3_PERF_SEUILS_DEFAUT, ...((cfg?.seuils as Partial<V3PerfSeuils>) ?? {}) };

    let cxQuery = sb.from("app_perf_connexions").select("*");
    if (opts.seulJoueurId) cxQuery = cxQuery.eq("joueur_id", opts.seulJoueurId);
    const { data: cxRows, error: cxError } = await cxQuery;
    if (cxError) {
      if (/app_perf_/.test(cxError.message)) return vide("Tables Performance absentes (migration 069).");
      throw cxError;
    }

    const ids = new Set<string>((cxRows ?? []).map((r) => r.joueur_id as string));
    if (opts.seulJoueurId) ids.add(opts.seulJoueurId);
    const idList = [...ids];

    const [joueursRes, joursRes, actRes, suiviRes, tousRes] = await Promise.all([
      idList.length
        ? sb.from("joueurs").select("id, prenom, nom, photo_url, categorie_age, coach_referent, date_naissance").in("id", idList)
        : Promise.resolve({ data: [] as Row[], error: null }),
      idList.length
        ? sb
            .from("app_perf_jours")
            .select("*")
            .in("joueur_id", idList)
            .gte("date", depuisIso)
            .in("source", modeDemo ? ["whoop", "demo"] : ["whoop"])
        : Promise.resolve({ data: [] as Row[], error: null }),
      idList.length
        ? sb
            .from("app_perf_activites")
            .select("*")
            .in("joueur_id", idList)
            .gte("debut", depuisIso)
            .in("source", modeDemo ? ["whoop", "demo"] : ["whoop"])
            .order("debut", { ascending: false })
            .limit(1000)
        : Promise.resolve({ data: [] as Row[], error: null }),
      idList.length
        ? sb.from("app_perf_suivi").select("*").in("joueur_id", idList).gte("date", depuisIso).order("date", { ascending: false })
        : Promise.resolve({ data: [] as Row[], error: null }),
      opts.admin
        ? sb.from("joueurs").select("id, prenom, nom").order("prenom")
        : Promise.resolve({ data: [] as Row[], error: null }),
    ]);
    for (const r of [joueursRes, joursRes, actRes, suiviRes, tousRes]) {
      if (r.error) v3LogError("loadPerformance", r.error.message);
    }

    const joueurs: V3PerfJoueur[] = ((joueursRes.data ?? []) as Row[])
      .map((r) => ({
        id: r.id as string,
        nom: nomComplet(r),
        photoUrl: str(r.photo_url),
        categorie: str(r.categorie_age),
        coach: str(r.coach_referent),
        mineur: estMineur(r.date_naissance),
      }))
      .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));

    const connexions: V3PerfConnexion[] = ((cxRows ?? []) as Row[]).map((r) => ({
      joueurId: r.joueur_id as string,
      statut: (r.statut as V3PerfConnexion["statut"]) ?? "non_connecte",
      consentementAt: str(r.consentement_at),
      autorisationParentale: Boolean(r.autorisation_parentale),
      connecteAt: str(r.connecte_at),
      derniereSync: str(r.derniere_sync),
      derniereErreur: str(r.derniere_erreur),
    }));

    const jours: V3PerfJour[] = ((joursRes.data ?? []) as Row[]).map((r) => ({
      joueurId: r.joueur_id as string,
      date: String(r.date),
      source: r.source as V3PerfJour["source"],
      recovery: num(r.recovery_score),
      hrv: num(r.hrv_ms),
      rhr: num(r.rhr),
      spo2: num(r.spo2),
      skinTemp: num(r.skin_temp),
      sleepMin: num(r.sleep_min),
      sleepPerf: num(r.sleep_perf),
      sleepDebtMin: num(r.sleep_debt_min),
      respRate: num(r.resp_rate),
      strain: num(r.strain),
      calories: num(r.calories),
    }));

    const activites: V3PerfActivite[] = ((actRes.data ?? []) as Row[]).map((r) => ({
      id: r.id as string,
      joueurId: r.joueur_id as string,
      source: r.source as V3PerfActivite["source"],
      debut: String(r.debut),
      fin: str(r.fin),
      sport: str(r.sport),
      strain: num(r.strain),
      calories: num(r.calories),
      fcMoy: num(r.fc_moy),
    }));

    const suivi: V3PerfSuivi[] = ((suiviRes.data ?? []) as Row[]).map((r) => ({
      id: r.id as string,
      joueurId: r.joueur_id as string,
      date: String(r.date),
      poidsKg: num(r.poids_kg),
      fatigue: num(r.fatigue),
      sommeilRessenti: num(r.sommeil_ressenti),
      douleurs: num(r.douleurs),
      douleursZone: str(r.douleurs_zone),
      motivation: num(r.motivation),
      dureeMin: num(r.duree_min),
      rpe: num(r.rpe),
      charge: num(r.charge),
      observations: str(r.observations),
      recommandations: str(r.recommandations),
    }));

    const autresJoueurs = ((tousRes.data ?? []) as Row[])
      .filter((r) => !ids.has(r.id as string))
      .map((r) => ({ id: r.id as string, nom: nomComplet(r) }));

    return {
      ready: true,
      error: null,
      modeDemo,
      whoopConfigure: whoopConfigure(),
      redirectUri: whoopRedirectUri(),
      webhookUrl: whoopWebhookUrl(),
      seuils,
      joueurs,
      connexions,
      jours,
      activites,
      suivi,
      autresJoueurs,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    v3LogError("loadPerformance", msg);
    return vide(msg);
  }
}
