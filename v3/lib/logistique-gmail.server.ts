import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import {
  logAnalyserEmailBillet,
  logCompleterSegmentAmadeus,
  logDossierZalagh,
  logExtraireInfosBillet,
  logPassagerCible,
  logRapprocherPersonne,
} from "./logistique-billets";
import type { LogPersonne } from "./logistique-types";
import { v3LogError } from "./log";

/** Seule boîte autorisée à alimenter les billets. */
export const GMAIL_BOITE = "s.abderrazzaq@frmt.ma";

/**
 * Mails Zalagh Voyages : transferts de l'agence + « Travel Document » Amadeus (envoyés au nom de l'agence).
 * Début de l'activité : 17 décembre 2026. Lecture seule.
 */
export const ZALAGH_DEPUIS = "2026/12/17";
export const ZALAGH_REQUETE = `(from:zalaghvoyages.com OR from:zalaghvoyages@gmail.com OR from:contact@zalaghvoyages.com OR from:pdg@zalaghvoyages.com OR from:zalagh.loubna@gmail.com OR from:noreply@doc.mail.amadeus.com) after:${ZALAGH_DEPUIS}`;

const SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const API = "https://gmail.googleapis.com/gmail/v1/users/me";

export function gmailConfigure(): boolean {
  return Boolean(process.env.GOOGLE_GMAIL_CLIENT_ID?.trim() && process.env.GOOGLE_GMAIL_CLIENT_SECRET?.trim());
}

export function gmailRedirectUri(origin: string): string {
  return process.env.GOOGLE_GMAIL_REDIRECT_URI?.trim() || `${origin.replace(/\/$/, "")}/auth/gmail/callback`;
}

export function gmailLienAutorisation(origin: string, state: string): string {
  const url = new URL(AUTH);
  url.searchParams.set("client_id", process.env.GOOGLE_GMAIL_CLIENT_ID!.trim());
  url.searchParams.set("redirect_uri", gmailRedirectUri(origin));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", SCOPE);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("login_hint", GMAIL_BOITE);
  url.searchParams.set("hd", "frmt.ma");
  url.searchParams.set("state", state);
  return url.toString();
}

export function gmailEtat(): string {
  return randomBytes(24).toString("base64url");
}

function cle(): Buffer {
  const secret = process.env.GOOGLE_GMAIL_CLIENT_SECRET?.trim() || "";
  if (!secret) throw new Error("Connexion Google non configurée.");
  return createHash("sha256").update(`cne-logistique-gmail:${secret}`).digest();
}

function chiffrer(texte: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", cle(), iv);
  const enc = Buffer.concat([c.update(texte, "utf8"), c.final()]);
  return `${iv.toString("base64")}.${c.getAuthTag().toString("base64")}.${enc.toString("base64")}`;
}

function dechiffrer(payload: string): string {
  const [iv, tag, data] = payload.split(".");
  const d = createDecipheriv("aes-256-gcm", cle(), Buffer.from(iv!, "base64"));
  d.setAuthTag(Buffer.from(tag!, "base64"));
  return Buffer.concat([d.update(Buffer.from(data!, "base64")), d.final()]).toString("utf8");
}

async function ecrireParam(cleNom: string, valeur: Record<string, unknown>) {
  const sb = await getSupabaseServerDataClient();
  const res = await sb.from("app_log_parametres").upsert({
    cle: cleNom,
    valeur,
    updated_at: new Date().toISOString(),
  });
  if (res.error) throw new Error(res.error.message);
}

async function lireParam(cleNom: string): Promise<Record<string, unknown>> {
  const sb = await getSupabaseServerDataClient();
  const { data, error } = await sb.from("app_log_parametres").select("valeur").eq("cle", cleNom).maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.valeur ?? {}) as Record<string, unknown>;
}

async function jetonAcces(): Promise<string> {
  const secret = await lireParam("messagerie_jeton");
  const chiffre = String(secret.refresh ?? "");
  if (!chiffre) throw new Error("Boîte non connectée. Autorisez d'abord la lecture Gmail.");
  const refresh = dechiffrer(chiffre);
  const body = new URLSearchParams({
    client_id: process.env.GOOGLE_GMAIL_CLIENT_ID!.trim(),
    client_secret: process.env.GOOGLE_GMAIL_CLIENT_SECRET!.trim(),
    refresh_token: refresh,
    grant_type: "refresh_token",
  });
  const res = await fetch(TOKEN, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
  const json = (await res.json()) as { access_token?: string; error?: string };
  if (!res.ok || !json.access_token) throw new Error(json.error || "Jeton Google refusé.");
  return json.access_token;
}

export async function gmailEnregistrerCode(origin: string, code: string): Promise<void> {
  if (!gmailConfigure()) throw new Error("Identifiants Google manquants sur le serveur.");
  const body = new URLSearchParams({
    code,
    client_id: process.env.GOOGLE_GMAIL_CLIENT_ID!.trim(),
    client_secret: process.env.GOOGLE_GMAIL_CLIENT_SECRET!.trim(),
    redirect_uri: gmailRedirectUri(origin),
    grant_type: "authorization_code",
  });
  const res = await fetch(TOKEN, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
  const json = (await res.json()) as { access_token?: string; refresh_token?: string; error?: string; error_description?: string };
  if (!res.ok || !json.access_token) throw new Error(json.error_description || json.error || "Autorisation Google refusée.");
  const profil = await fetch(`${API}/profile`, { headers: { Authorization: `Bearer ${json.access_token}` } });
  const qui = (await profil.json()) as { emailAddress?: string };
  const email = (qui.emailAddress ?? "").toLowerCase();
  if (email !== GMAIL_BOITE) {
    throw new Error(`La boîte autorisée est ${email || "inconnue"}. Seul ${GMAIL_BOITE} peut alimenter les billets.`);
  }
  if (!json.refresh_token) throw new Error("Google n'a pas renvoyé de jeton durable. Réessayez en acceptant l'accès hors ligne.");
  await ecrireParam("messagerie_jeton", { refresh: chiffrer(json.refresh_token), email });
  const mail = await lireParam("messagerie");
  await ecrireParam("messagerie", {
    ...mail,
    connectee: true,
    fournisseur: "gmail",
    adresse: GMAIL_BOITE,
    filtre: ZALAGH_REQUETE,
    note: "Connectée — lecture seule Zalagh Voyages",
  });
}

type Part = { mimeType?: string; body?: { data?: string }; parts?: Part[] };

function decoder(data: string): string {
  return Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
}

function collecter(part: Part | undefined, out: { plain: string[]; html: string[] }) {
  if (!part) return;
  if (part.body?.data && part.mimeType === "text/plain") out.plain.push(decoder(part.body.data));
  else if (part.body?.data && part.mimeType === "text/html") out.html.push(decoder(part.body.data));
  for (const enfant of part.parts ?? []) collecter(enfant, out);
}

function htmlVersTexte(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|h\d|li)>/gi, "\n")
    .replace(/<\/td>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
}

function entete(headers: { name?: string; value?: string }[] | undefined, nom: string): string {
  return headers?.find((h) => h.name?.toLowerCase() === nom.toLowerCase())?.value ?? "";
}

export type ReleveZalagh = { crees: number; ignores: number; sansVol: number; lus: number; misAJour: number };

type Existant = { id: string; prix_ttc: number | null; billet_emis: boolean | null; numero_billet: string | null };

async function listerMessages(access: string): Promise<{ id: string }[]> {
  const out: { id: string }[] = [];
  let pageToken = "";
  for (let page = 0; page < 6; page++) {
    const url = `${API}/messages?maxResults=50&q=${encodeURIComponent(ZALAGH_REQUETE)}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${access}` } });
    const json = (await res.json()) as { messages?: { id: string }[]; nextPageToken?: string; error?: { message?: string } };
    if (!res.ok) throw new Error(json.error?.message || "Lecture Gmail impossible.");
    out.push(...(json.messages ?? []));
    if (!json.nextPageToken) break;
    pageToken = json.nextPageToken;
  }
  return out;
}

export async function releverBilletsZalagh(): Promise<ReleveZalagh> {
  const access = await jetonAcces();
  const messages = await listerMessages(access);

  const sb = await getSupabaseServerDataClient();
  const { data: deja, error: errDeja } = await sb
    .from("app_log_billets")
    .select("id, pnr, numero_vol, date_vol, nom_passager, extrait, prix_ttc, billet_emis, numero_billet")
    .eq("source", "email");
  if (errDeja) throw new Error(errDeja.message);
  const connus = new Map<string, Existant>();
  for (const b of deja ?? []) {
    const cle = `|${String(b.pnr ?? "")}|${String(b.numero_vol ?? "")}|${String(b.date_vol ?? "")}|${String(b.nom_passager ?? "")}`.toLowerCase();
    connus.set(cle, {
      id: String(b.id),
      prix_ttc: b.prix_ttc == null ? null : Number(b.prix_ttc),
      billet_emis: b.billet_emis as boolean | null,
      numero_billet: (b.numero_billet as string | null) ?? null,
    });
  }

  const { data: joueurs } = await sb.from("joueurs").select("id, prenom, nom");
  const { data: coachs } = await sb.from("entraineurs").select("id, prenom, nom");
  const personnes: LogPersonne[] = [
    ...(joueurs ?? []).map((j) => ({
      key: `j:${j.id}`,
      type: "joueur" as const,
      id: j.id as string,
      nom: `${j.prenom ?? ""} ${j.nom ?? ""}`.trim(),
      prenom: String(j.prenom ?? ""),
      nomFamille: String(j.nom ?? ""),
      fonction: null,
      categorie: null,
      photoUrl: null,
    })),
    ...(coachs ?? []).map((c) => ({
      key: `e:${c.id}`,
      type: "staff" as const,
      id: c.id as string,
      nom: `${c.prenom ?? ""} ${c.nom ?? ""}`.trim(),
      prenom: String(c.prenom ?? ""),
      nomFamille: String(c.nom ?? ""),
      fonction: null,
      categorie: null,
      photoUrl: null,
    })),
  ];

  // nettoyage : les propositions automatiques non validées qui ne sont que des réservations (pas de billet émis)
  const purge = await sb
    .from("app_log_billets")
    .delete()
    .eq("source", "email")
    .eq("statut", "a_valider")
    .not("billet_emis", "is", true);
  if (purge.error) v3LogError("gmail purge reservations", purge.error.message);
  for (const [cle, v] of [...connus]) if (!v.billet_emis) connus.delete(cle);

  let crees = 0;
  let ignores = 0;
  let sansVol = 0;
  let misAJour = 0;
  for (const msg of messages) {
    const det = await fetch(`${API}/messages/${msg.id}?format=full`, { headers: { Authorization: `Bearer ${access}` } });
    const mail = (await det.json()) as {
      id?: string;
      internalDate?: string;
      payload?: Part & { headers?: { name?: string; value?: string }[] };
      error?: { message?: string };
    };
    if (!det.ok) {
      v3LogError("gmail message", mail.error?.message || msg.id);
      continue;
    }
    const corps = { plain: [] as string[], html: [] as string[] };
    collecter(mail.payload, corps);
    const texte = (corps.plain.join("\n") || htmlVersTexte(corps.html.join("\n"))).slice(0, 20000);
    const sujet = entete(mail.payload?.headers, "Subject");
    const expediteur = entete(mail.payload?.headers, "From").toLowerCase();
    // Les « Travel Document » Amadeus viennent de n'importe quelle agence : on ne garde que Zalagh Voyages.
    if (expediteur.includes("amadeus") && !/ZALAGH\s+VOYAGES/i.test(texte)) {
      sansVol += 1;
      continue;
    }
    const recu = mail.internalDate ? new Date(Number(mail.internalDate)).toISOString() : new Date().toISOString();

    const infos = logExtraireInfosBillet(texte);
    const cible = logPassagerCible(sujet, infos);
    const dossier = logDossierZalagh(texte);
    const brutsSegments = logAnalyserEmailBillet(`${sujet}\n${texte}`);
    // un seul passager par mail (celui du billet / de l'objet) : on déduplique les vols
    const vus = new Set<string>();
    const segments = brutsSegments
      .filter((s) => {
        const k = `${s.numeroVol}|${s.dateVol}`;
        if (vus.has(k)) return false;
        vus.add(k);
        return true;
      })
      .map((s) => logCompleterSegmentAmadeus(texte, { ...s, nomPassager: cible || s.nomPassager, pnr: s.pnr || dossier }))
      .sort((a, b) => (a.dateVol || "").localeCompare(b.dateVol || ""));
    if (!segments.length) {
      sansVol += 1;
      continue;
    }
    // seuls les billets réellement émis (section « BILLET D'AVION » avec n° de billet) sont pris en compte
    if (!infos.billets.length) {
      sansVol += 1;
      continue;
    }

    let premier = true;
    for (const s of segments) {
      const cleDoublon = `|${s.pnr}|${s.numeroVol}|${s.dateVol}|${s.nomPassager}`.toLowerCase();
      const code = s.numeroVol.slice(0, 2);
      const billetsCompagnie = infos.billets.filter((b) => b.compagnie === code);
      const numeroBillet = billetsCompagnie.map((b) => b.numero).join(" ; ") || null;
      const emis = billetsCompagnie.length > 0;
      const prix = premier ? infos.prixTtc : null;
      const existant = connus.get(cleDoublon);
      if (!existant && !emis) continue; // vol sans billet émis : réservation seulement, ignoré
      if (existant) {
        // même vol déjà connu : on complète seulement ce qui manquait (prix, billet émis), sans toucher au statut ni au paiement
        const patch: Record<string, unknown> = {};
        if (emis && !existant.billet_emis) {
          patch.billet_emis = true;
          patch.numero_billet = numeroBillet;
        }
        if (prix != null && existant.prix_ttc == null) {
          patch.prix_ttc = prix;
          patch.prix_par_personne = infos.prixParPersonne;
          patch.devise = infos.devise;
        }
        if (Object.keys(patch).length) {
          patch.updated_at = new Date().toISOString();
          const up = await sb.from("app_log_billets").update(patch).eq("id", existant.id);
          if (up.error) v3LogError("gmail billet maj", up.error.message);
          else {
            misAJour += 1;
            connus.set(cleDoublon, { ...existant, prix_ttc: (patch.prix_ttc as number | undefined) ?? existant.prix_ttc, billet_emis: (patch.billet_emis as boolean | undefined) ?? existant.billet_emis });
          }
        } else ignores += 1;
        premier = false;
        continue;
      }
      const p = logRapprocherPersonne(s.nomPassager, personnes);
      const k = p?.key ?? "";
      const [prefix, id] = k.includes(":") ? [k.slice(0, 1), k.slice(2)] : ["", ""];
      const ins = await sb.from("app_log_billets").insert({
        beneficiaire_type: prefix === "j" ? "joueur" : "staff",
        joueur_id: prefix === "j" && id ? id : null,
        entraineur_id: prefix === "e" && id ? id : null,
        nom_passager: s.nomPassager || null,
        sens: s.sens,
        date_vol: s.dateVol || null,
        heure_depart: s.heureDepart || null,
        heure_arrivee: s.heureArrivee || null,
        numero_vol: s.numeroVol || null,
        compagnie: s.compagnie || null,
        origine: s.origine || null,
        destination: s.destination || null,
        pnr: s.pnr || null,
        source: "email",
        email_sujet: sujet || null,
        email_recu_le: recu,
        extrait: { gmailId: msg.id, confiance: s.confiance },
        statut: "a_valider",
        utiliser_pour_presence: (p?.type ?? "staff") === "staff",
        prix_ttc: prix,
        prix_par_personne: prix != null ? infos.prixParPersonne : false,
        devise: prix != null ? infos.devise : null,
        numero_billet: numeroBillet,
        billet_emis: emis,
        paiement_statut: "a_payer",
        updated_at: new Date().toISOString(),
      });
      if (ins.error) {
        v3LogError("gmail billet", ins.error.message);
        continue;
      }
      connus.set(cleDoublon, { id: "", prix_ttc: prix, billet_emis: emis, numero_billet: numeroBillet });
      crees += 1;
      premier = false;
    }
  }

  const mail = await lireParam("messagerie");
  await ecrireParam("messagerie", {
    ...mail,
    connectee: true,
    fournisseur: "gmail",
    adresse: GMAIL_BOITE,
    filtre: ZALAGH_REQUETE,
    note: `Dernière relève : ${crees} proposé(s), ${misAJour} complété(s), ${ignores} déjà connu(s), ${sansVol} sans vol — ${new Date().toLocaleString("fr-MA", { timeZone: "Africa/Casablanca" })}`,
  });
  await sb.from("app_log_journal").insert({
    action: "releve_zalagh",
    detail: { crees, ignores, sansVol, misAJour, lus: messages.length },
  });
  return { crees, ignores, sansVol, misAJour, lus: messages.length };
}
