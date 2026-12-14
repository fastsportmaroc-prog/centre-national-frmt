import "server-only";

import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { v3LogError } from "./log";

/**
 * Intégration WHOOP API v2 (OAuth 2.0).
 * Identifiants : variables d'environnement Vercel WHOOP_CLIENT_ID / WHOOP_CLIENT_SECRET
 * (jamais en base, jamais côté navigateur). Jetons chiffrés AES-256-GCM dans app_perf_tokens.
 */
export const WHOOP_AUTH_URL = "https://api.prod.whoop.com/oauth/oauth2/auth";
export const WHOOP_TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token";
export const WHOOP_API = "https://api.prod.whoop.com/developer";
export const WHOOP_SCOPES = [
  "offline",
  "read:recovery",
  "read:cycles",
  "read:sleep",
  "read:workout",
  "read:profile",
  "read:body_measurement",
];

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://centre-national-frmt.vercel.app").replace(/\/$/, "");
}

export function whoopRedirectUri(): string {
  return process.env.WHOOP_REDIRECT_URI?.trim() || `${siteUrl()}/auth/whoop/callback`;
}

export function whoopWebhookUrl(): string {
  return `${siteUrl()}/auth/whoop/webhook`;
}

function clientId(): string | null {
  return process.env.WHOOP_CLIENT_ID?.trim() || null;
}

function clientSecret(): string | null {
  return process.env.WHOOP_CLIENT_SECRET?.trim() || null;
}

export function whoopConfigure(): boolean {
  return Boolean(clientId() && clientSecret());
}

// ---------- chiffrement des jetons ----------
function cle(): Buffer {
  const secret = process.env.PERF_TOKEN_KEY?.trim() || clientSecret() || "";
  if (!secret) throw new Error("WHOOP non configuré (WHOOP_CLIENT_SECRET manquant).");
  return createHash("sha256").update(`cne-perf-whoop:${secret}`).digest();
}

export function chiffrer(texte: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", cle(), iv);
  const enc = Buffer.concat([c.update(texte, "utf8"), c.final()]);
  return `${iv.toString("base64")}.${c.getAuthTag().toString("base64")}.${enc.toString("base64")}`;
}

export function dechiffrer(payload: string): string {
  const [iv, tag, data] = payload.split(".");
  const d = createDecipheriv("aes-256-gcm", cle(), Buffer.from(iv!, "base64"));
  d.setAuthTag(Buffer.from(tag!, "base64"));
  return Buffer.concat([d.update(Buffer.from(data!, "base64")), d.final()]).toString("utf8");
}

// ---------- OAuth ----------
export async function whoopLienConnexion(joueurId: string, createdBy: string | null): Promise<string> {
  const id = clientId();
  if (!id) throw new Error("Identifiants WHOOP non configurés.");
  const admin = createSupabaseAdminClient();
  if (!admin) throw new Error("Clé serveur Supabase manquante.");
  // WHOOP exige un state de 8 caractères.
  const state = randomBytes(6).toString("base64url").slice(0, 8);
  const { error } = await admin.from("app_perf_oauth_states").insert({ state, joueur_id: joueurId, created_by: createdBy });
  if (error) throw new Error(error.message);
  await admin
    .from("app_perf_connexions")
    .update({ statut: "en_attente", updated_at: new Date().toISOString() })
    .eq("joueur_id", joueurId)
    .neq("statut", "connecte");
  const url = new URL(WHOOP_AUTH_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", id);
  url.searchParams.set("redirect_uri", whoopRedirectUri());
  url.searchParams.set("scope", WHOOP_SCOPES.join(" "));
  url.searchParams.set("state", state);
  return url.toString();
}

type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope?: string;
};

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(WHOOP_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`WHOOP jeton ${res.status} : ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as TokenResponse;
}

async function enregistrerJetons(joueurId: string, t: TokenResponse, ancienRefresh?: string | null) {
  const admin = createSupabaseAdminClient();
  if (!admin) throw new Error("Clé serveur Supabase manquante.");
  const refresh = t.refresh_token ?? ancienRefresh ?? null;
  const { error } = await admin.from("app_perf_tokens").upsert({
    joueur_id: joueurId,
    access_token_enc: chiffrer(t.access_token),
    refresh_token_enc: refresh ? chiffrer(refresh) : null,
    expires_at: new Date(Date.now() + (t.expires_in - 60) * 1000).toISOString(),
    scope: t.scope ?? null,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}

/** Callback OAuth : échange le code, enregistre les jetons, lance l'import de l'historique. */
export async function whoopCallback(code: string, state: string): Promise<{ joueurId: string }> {
  const admin = createSupabaseAdminClient();
  if (!admin) throw new Error("Clé serveur Supabase manquante.");
  const { data: st } = await admin.from("app_perf_oauth_states").select("joueur_id, created_at").eq("state", state).maybeSingle();
  if (!st) throw new Error("Lien de connexion invalide ou expiré.");
  await admin.from("app_perf_oauth_states").delete().eq("state", state);
  if (Date.now() - new Date(st.created_at as string).getTime() > 24 * 3600_000) {
    throw new Error("Lien de connexion expiré (24 h). Générez un nouveau lien.");
  }
  const joueurId = st.joueur_id as string;
  const t = await tokenRequest({
    grant_type: "authorization_code",
    code,
    redirect_uri: whoopRedirectUri(),
    client_id: clientId()!,
    client_secret: clientSecret()!,
  });
  await enregistrerJetons(joueurId, t);
  let whoopUserId: string | null = null;
  try {
    const profil = await apiGet<{ user_id: number }>(t.access_token, "/v2/user/profile/basic");
    whoopUserId = String(profil.user_id);
  } catch (e) {
    v3LogError("whoop profil", e instanceof Error ? e.message : String(e));
  }
  await admin
    .from("app_perf_connexions")
    .update({
      statut: "connecte",
      whoop_user_id: whoopUserId,
      connecte_at: new Date().toISOString(),
      derniere_erreur: null,
      updated_at: new Date().toISOString(),
    })
    .eq("joueur_id", joueurId);
  return { joueurId };
}

async function jetonValide(joueurId: string): Promise<string> {
  const admin = createSupabaseAdminClient();
  if (!admin) throw new Error("Clé serveur Supabase manquante.");
  const { data } = await admin.from("app_perf_tokens").select("*").eq("joueur_id", joueurId).maybeSingle();
  if (!data) throw new Error("Aucun jeton WHOOP : le joueur doit se connecter.");
  if (new Date(data.expires_at as string).getTime() > Date.now() + 30_000) {
    return dechiffrer(data.access_token_enc as string);
  }
  if (!data.refresh_token_enc) throw new Error("Jeton expiré sans renouvellement : reconnecter WHOOP.");
  const refresh = dechiffrer(data.refresh_token_enc as string);
  const t = await tokenRequest({
    grant_type: "refresh_token",
    refresh_token: refresh,
    client_id: clientId()!,
    client_secret: clientSecret()!,
    scope: "offline",
  });
  await enregistrerJetons(joueurId, t, refresh);
  return t.access_token;
}

async function apiGet<T>(token: string, path: string, params?: Record<string, string>): Promise<T> {
  const url = new URL(`${WHOOP_API}${path}`);
  for (const [k, v] of Object.entries(params ?? {})) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (res.status === 429) throw new Error("WHOOP : trop de requêtes, réessayer plus tard.");
  if (!res.ok) throw new Error(`WHOOP ${path} ${res.status}`);
  return (await res.json()) as T;
}

async function apiCollection<T>(token: string, path: string, start: string): Promise<T[]> {
  const out: T[] = [];
  let next: string | undefined;
  for (let page = 0; page < 60; page++) {
    const params: Record<string, string> = { limit: "25", start };
    if (next) params.nextToken = next;
    const res = await apiGet<{ records: T[]; next_token?: string | null }>(token, path, params);
    out.push(...(res.records ?? []));
    if (!res.next_token) break;
    next = res.next_token;
  }
  return out;
}

type WCycle = { id: number; start: string; score?: { strain?: number; kilojoule?: number } | null };
type WRecovery = {
  cycle_id: number;
  score?: {
    recovery_score?: number;
    resting_heart_rate?: number;
    hrv_rmssd_milli?: number;
    spo2_percentage?: number;
    skin_temp_celsius?: number;
  } | null;
};
type WSleep = {
  id: string;
  end: string;
  nap?: boolean;
  score?: {
    stage_summary?: {
      total_light_sleep_time_milli?: number;
      total_slow_wave_sleep_time_milli?: number;
      total_rem_sleep_time_milli?: number;
    };
    sleep_needed?: { need_from_sleep_debt_milli?: number };
    respiratory_rate?: number;
    sleep_performance_percentage?: number;
  } | null;
};
type WWorkout = {
  id: string;
  start: string;
  end: string;
  sport_name?: string;
  score?: { strain?: number; kilojoule?: number; average_heart_rate?: number; max_heart_rate?: number } | null;
};

const kcal = (kj?: number | null) => (kj == null ? null : Math.round(kj / 4.184));
/** Jour calendaire au Maroc (AAAA-MM-JJ). */
const jourLocal = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Africa/Casablanca" });

/** Synchronise un joueur depuis une date (import de l'historique : 365 jours par défaut). */
export async function whoopSync(joueurId: string, depuisJours = 14): Promise<{ jours: number; activites: number }> {
  const admin = createSupabaseAdminClient();
  if (!admin) throw new Error("Clé serveur Supabase manquante.");
  try {
    const token = await jetonValide(joueurId);
    const start = new Date(Date.now() - depuisJours * 86400_000).toISOString();
    const [cycles, recoveries, sleeps, workouts] = await Promise.all([
      apiCollection<WCycle>(token, "/v2/cycle", start),
      apiCollection<WRecovery>(token, "/v2/recovery", start),
      apiCollection<WSleep>(token, "/v2/activity/sleep", start),
      apiCollection<WWorkout>(token, "/v2/activity/workout", start),
    ]);

    const parJour = new Map<string, Record<string, unknown>>();
    const ligne = (date: string) => {
      const l = parJour.get(date) ?? { joueur_id: joueurId, date, source: "whoop" };
      parJour.set(date, l);
      return l;
    };
    const dateCycle = new Map<number, string>();
    for (const c of cycles) {
      const date = jourLocal(c.start);
      dateCycle.set(c.id, date);
      const l = ligne(date);
      l.strain = c.score?.strain ?? null;
      l.calories = kcal(c.score?.kilojoule);
    }
    for (const r of recoveries) {
      const date = dateCycle.get(r.cycle_id);
      if (!date || !r.score) continue;
      const l = ligne(date);
      l.recovery_score = r.score.recovery_score != null ? Math.round(r.score.recovery_score) : null;
      l.rhr = r.score.resting_heart_rate != null ? Math.round(r.score.resting_heart_rate) : null;
      l.hrv_ms = r.score.hrv_rmssd_milli ?? null;
      l.spo2 = r.score.spo2_percentage ?? null;
      l.skin_temp = r.score.skin_temp_celsius ?? null;
    }
    for (const s of sleeps) {
      if (s.nap || !s.score) continue;
      const l = ligne(jourLocal(s.end));
      const st = s.score.stage_summary;
      const ms =
        (st?.total_light_sleep_time_milli ?? 0) +
        (st?.total_slow_wave_sleep_time_milli ?? 0) +
        (st?.total_rem_sleep_time_milli ?? 0);
      l.sleep_min = ms ? Math.round(ms / 60000) : null;
      l.sleep_perf = s.score.sleep_performance_percentage ?? null;
      l.sleep_debt_min = s.score.sleep_needed?.need_from_sleep_debt_milli
        ? Math.round(s.score.sleep_needed.need_from_sleep_debt_milli / 60000)
        : null;
      l.resp_rate = s.score.respiratory_rate ?? null;
    }

    const lignes = [...parJour.values()].map((l) => ({ ...l, updated_at: new Date().toISOString() }));
    if (lignes.length) {
      const { error } = await admin.from("app_perf_jours").upsert(lignes, { onConflict: "joueur_id,date,source" });
      if (error) throw new Error(error.message);
    }
    const acts = workouts.map((w) => ({
      joueur_id: joueurId,
      source: "whoop",
      whoop_id: String(w.id),
      debut: w.start,
      fin: w.end,
      sport: w.sport_name ?? null,
      strain: w.score?.strain ?? null,
      calories: kcal(w.score?.kilojoule),
      fc_moy: w.score?.average_heart_rate ?? null,
      fc_max: w.score?.max_heart_rate ?? null,
      updated_at: new Date().toISOString(),
    }));
    if (acts.length) {
      const { error } = await admin.from("app_perf_activites").upsert(acts, { onConflict: "source,whoop_id" });
      if (error) throw new Error(error.message);
    }
    await admin
      .from("app_perf_connexions")
      .update({ statut: "connecte", derniere_sync: new Date().toISOString(), derniere_erreur: null })
      .eq("joueur_id", joueurId);
    return { jours: lignes.length, activites: acts.length };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await admin
      .from("app_perf_connexions")
      .update({ statut: "erreur", derniere_erreur: msg.slice(0, 300) })
      .eq("joueur_id", joueurId);
    throw e;
  }
}

/** Déconnexion : révoque l'accès chez WHOOP (si possible) puis supprime les jetons. */
export async function whoopDeconnecter(joueurId: string): Promise<void> {
  const admin = createSupabaseAdminClient();
  if (!admin) throw new Error("Clé serveur Supabase manquante.");
  try {
    const token = await jetonValide(joueurId);
    await fetch(`${WHOOP_API}/v2/user/access`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
  } catch (e) {
    v3LogError("whoop revoke", e instanceof Error ? e.message : String(e));
  }
  await admin.from("app_perf_tokens").delete().eq("joueur_id", joueurId);
  await admin
    .from("app_perf_connexions")
    .update({ statut: "revoque", whoop_user_id: null, derniere_erreur: null, updated_at: new Date().toISOString() })
    .eq("joueur_id", joueurId);
}

/** Vérifie la signature d'un webhook WHOOP (HMAC-SHA256 base64 de timestamp + corps brut). */
export function whoopSignatureValide(rawBody: string, signature: string | null, timestamp: string | null): boolean {
  const secret = clientSecret();
  if (!secret || !signature || !timestamp) return false;
  const attendu = createHmac("sha256", secret).update(timestamp + rawBody).digest("base64");
  const a = Buffer.from(attendu);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function whoopJoueurParUserId(userId: string): Promise<string | null> {
  const admin = createSupabaseAdminClient();
  if (!admin) return null;
  const { data } = await admin.from("app_perf_connexions").select("joueur_id").eq("whoop_user_id", userId).maybeSingle();
  return (data?.joueur_id as string) ?? null;
}
