import "server-only";

import crypto from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { v3CreneauAffiche, v3NomCourt } from "./format";
import { v3NomLieu } from "./lieux";
import { v3LogError } from "./log";

/* ------------------------------------------------------------------ */
/* Web Push (RFC 8291 aes128gcm + VAPID RFC 8292), sans dépendance.     */
/* ------------------------------------------------------------------ */

const TZ = "Africa/Casablanca";
const SUBJECT = "mailto:s.abderrazzaq@frmt.ma";

export type V3PushSub = { id: string; endpoint: string; p256dh: string; auth: string };
export type V3PushPayload = { title: string; body: string; url: string; tag?: string };

const b64u = (buf: Buffer) => buf.toString("base64url");
const fromB64u = (s: string) => Buffer.from(s.replace(/=+$/, ""), "base64url");

function admin() {
  const client = createSupabaseAdminClient();
  if (!client) throw new Error("Client Supabase admin indisponible (clé service manquante).");
  return client;
}

type Jwk = { x?: string; y?: string; [k: string]: unknown };
type VapidKeys = { publicKey: string; privateJwk: Jwk };

/** Clés VAPID stockées dans app_push_config (générées au premier usage). */
export async function v3PushVapid(): Promise<VapidKeys> {
  const db = admin();
  const { data, error } = await db
    .from("app_push_config")
    .select("vapid_public, vapid_private_jwk")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (data?.vapid_public && data.vapid_private_jwk) {
    return { publicKey: data.vapid_public as string, privateJwk: data.vapid_private_jwk as Jwk };
  }
  const { privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = privateKey.export({ format: "jwk" }) as Jwk;
  const publicKey = b64u(Buffer.concat([Buffer.from([4]), fromB64u(jwk.x!), fromB64u(jwk.y!)]));
  const { error: upError } = await db
    .from("app_push_config")
    .upsert({ id: 1, vapid_public: publicKey, vapid_private_jwk: jwk });
  if (upError) throw new Error(upError.message);
  return { publicKey, privateJwk: jwk };
}

function hmac(key: Buffer, data: Buffer): Buffer {
  return crypto.createHmac("sha256", key).update(data).digest();
}

function chiffrer(sub: V3PushSub, payload: Buffer): Buffer {
  const uaPublic = fromB64u(sub.p256dh);
  const authSecret = fromB64u(sub.auth);
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const secret = ecdh.computeSecret(uaPublic);

  const prkKey = hmac(authSecret, secret);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic, Buffer.from([1])]);
  const ikm = hmac(prkKey, keyInfo);
  const salt = crypto.randomBytes(16);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01", "binary")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01", "binary")).subarray(0, 12);

  const cipher = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const enc = Buffer.concat([cipher.update(Buffer.concat([payload, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);

  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, enc]);
}

function jwtVapid(endpoint: string, vapid: VapidKeys): string {
  const aud = new URL(endpoint).origin;
  const head = b64u(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(
    Buffer.from(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT }))
  );
  const key = crypto.createPrivateKey({ key: vapid.privateJwk as never, format: "jwk" });
  const sig = crypto.sign("sha256", Buffer.from(`${head}.${body}`), { key, dsaEncoding: "ieee-p1363" });
  return `${head}.${body}.${b64u(sig)}`;
}

/** Envoie une notification ; supprime l'abonnement s'il n'existe plus (404/410). */
export async function v3PushEnvoyer(sub: V3PushSub, payload: V3PushPayload, vapid: VapidKeys): Promise<boolean> {
  const db = admin();
  try {
    const body = chiffrer(sub, Buffer.from(JSON.stringify(payload)));
    const res = await fetch(sub.endpoint, {
      method: "POST",
      headers: {
        TTL: "43200",
        Urgency: "high",
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        Authorization: `vapid t=${jwtVapid(sub.endpoint, vapid)}, k=${vapid.publicKey}`,
      },
      body: new Uint8Array(body),
    });
    if (res.status === 404 || res.status === 410) {
      await db.from("app_push_subscriptions").delete().eq("id", sub.id);
      return false;
    }
    if (!res.ok) {
      const txt = (await res.text().catch(() => "")).slice(0, 300);
      await db.from("app_push_subscriptions").update({ last_error: `${res.status} ${txt}` }).eq("id", sub.id);
      return false;
    }
    await db.from("app_push_subscriptions").update({ last_ok_at: new Date().toISOString(), last_error: null }).eq("id", sub.id);
    return true;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    v3LogError("push envoi", msg);
    await db.from("app_push_subscriptions").update({ last_error: msg.slice(0, 300) }).eq("id", sub.id);
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Récap du programme d'une journée                                     */
/* ------------------------------------------------------------------ */

/** Date et heure courantes à Casablanca. */
export function v3PushMaintenant(): { date: string; heure: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, heure: Number(get("hour")) };
}

export function v3PushLendemain(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function jourLong(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}

export async function v3PushRecapJour(date: string, titrePrefixe = "Programme"): Promise<V3PushPayload> {
  const db = admin();
  const { data: rows, error } = await db
    .from("app_seances")
    .select("id, heure_debut, duree_minutes, axe_id, axe2_id, terrain_id, lieu, coach_id, coach2_id")
    .eq("date_seance", date)
    .eq("annulee", false)
    .order("heure_debut");
  if (error) throw new Error(error.message);
  const seances = rows ?? [];
  const url = `/v3/programme?date=${date}`;
  const titreJour = jourLong(date);
  if (!seances.length) {
    return { title: `📋 ${titrePrefixe} — ${titreJour}`, body: "Aucune séance prévue.", url, tag: `prog-${date}` };
  }

  const ids = seances.map((s) => s.id as string);
  const [{ data: liens }, { data: axes }, { data: coachs }, { data: terrains }] = await Promise.all([
    db.from("app_seance_joueurs").select("seance_id, joueur_id").in("seance_id", ids),
    db.from("app_axes").select("id, nom, emoji"),
    db.from("entraineurs").select("id, prenom, nom"),
    db.from("infrastructures").select("id, nom, surface"),
  ]);
  const joueurIds = [...new Set((liens ?? []).map((l) => l.joueur_id as string))];
  const { data: joueurs } = joueurIds.length
    ? await db.from("joueurs").select("id, prenom, nom").in("id", joueurIds)
    : { data: [] as { id: string; prenom: string; nom: string }[] };

  const axeById = new Map((axes ?? []).map((a) => [a.id as string, { nom: String(a.nom ?? ""), emoji: String(a.emoji ?? "") }]));
  const court = (p: { prenom?: unknown; nom?: unknown }) => v3NomCourt(String(p.prenom ?? ""), String(p.nom ?? ""));
  const coachById = new Map((coachs ?? []).map((c) => [c.id as string, court(c)]));
  const joueurById = new Map((joueurs ?? []).map((j) => [j.id as string, court(j)]));
  const terrainById = new Map((terrains ?? []).map((t) => [t.id as string, t]));
  const joueursBySeance = new Map<string, string[]>();
  for (const l of liens ?? []) {
    const nom = joueurById.get(l.joueur_id as string);
    if (!nom) continue;
    const list = joueursBySeance.get(l.seance_id as string) ?? [];
    list.push(nom);
    joueursBySeance.set(l.seance_id as string, list);
  }

  const lignes = seances.map((s) => {
    const axe = axeById.get(s.axe_id as string);
    const axe2 = s.axe2_id ? axeById.get(s.axe2_id as string) : undefined;
    const t = s.terrain_id ? terrainById.get(s.terrain_id as string) : undefined;
    const lieu = s.terrain_id
      ? v3NomLieu(s.terrain_id as string, (t?.nom as string) ?? null, (t?.surface as string) ?? null)
      : (s.lieu as string) || null;
    const coachsNoms = [s.coach_id, s.coach2_id]
      .map((id) => (id ? coachById.get(id as string) : null))
      .filter(Boolean)
      .join(" + ");
    const parts = [
      `${v3CreneauAffiche(String(s.heure_debut), Number(s.duree_minutes ?? 60), "–")} ${axe?.emoji ?? ""}${axe2 ? `+${axe2.emoji}` : ""} ${axe?.nom ?? ""}`.trim(),
      (joueursBySeance.get(s.id as string) ?? []).join(", "),
      lieu,
      coachsNoms ? `👤 ${coachsNoms}` : null,
    ].filter(Boolean);
    return parts.join(" · ");
  });

  let body = lignes.join("\n");
  if (body.length > 1800) body = `${body.slice(0, 1790)}…`;
  return {
    title: `📋 ${titrePrefixe} — ${titreJour} (${seances.length} séance${seances.length > 1 ? "s" : ""})`,
    body,
    url,
    tag: `prog-${date}`,
  };
}

export async function v3PushAbonnements(filtre: { userId?: string; emails?: string[] }): Promise<V3PushSub[]> {
  const db = admin();
  let q = db.from("app_push_subscriptions").select("id, endpoint, p256dh, auth, email, user_id");
  if (filtre.userId) q = q.eq("user_id", filtre.userId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const emails = filtre.emails?.map((e) => e.toLowerCase());
  return (data ?? [])
    .filter((s) => !emails || emails.includes(String(s.email ?? "").toLowerCase()))
    .map((s) => ({ id: s.id as string, endpoint: s.endpoint as string, p256dh: s.p256dh as string, auth: s.auth as string }));
}

export async function v3PushConfig() {
  const { data, error } = await admin()
    .from("app_push_config")
    .select("cron_token, digest_emails, digest_heure, last_digest_for")
    .eq("id", 1)
    .maybeSingle();
  if (error || !data) throw new Error(error?.message ?? "app_push_config absente (migration 074).");
  return data as { cron_token: string; digest_emails: string[]; digest_heure: number; last_digest_for: string | null };
}

export async function v3PushMarquerEnvoye(date: string) {
  await admin().from("app_push_config").update({ last_digest_for: date }).eq("id", 1);
}

export async function v3PushEnregistrer(input: {
  userId: string;
  email: string | null;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
}) {
  const { error } = await admin()
    .from("app_push_subscriptions")
    .upsert(
      {
        user_id: input.userId,
        email: input.email,
        endpoint: input.endpoint,
        p256dh: input.p256dh,
        auth: input.auth,
        user_agent: input.userAgent,
        last_error: null,
      },
      { onConflict: "endpoint" }
    );
  if (error) throw new Error(error.message);
}
