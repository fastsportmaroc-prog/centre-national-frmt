"use server";

import { revalidatePath } from "next/cache";
import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { v3Peut } from "./acces.server";
import { v3TodayISO } from "./format";
import { v3LogError } from "./log";
import { jrContexte, jrNonLues, jrSejours } from "./joueur.server";
import { JR_RESPONSABLES_EMAILS, jrNotifier, jrUserIdsParEmails } from "./joueur-notif.server";
import { DEMANDE_TYPE_LABELS, JR_BASE, MOTIFS_HEB_EXCEPTION, hebHorsDelai, nuitsEntre, type DemandeType } from "./joueur-types";

export type JrResult = { ok: boolean; error: string | null; id?: string | null };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const REFUS: JrResult = { ok: false, error: "Action non autorisée pour ce compte." };

function revalider() {
  revalidatePath(`${JR_BASE}`, "layout");
  revalidatePath("/v3/logistique");
}

async function prevenirLogistique(titre: string, corps: string, demandeId: string, cle: string) {
  const ids = await jrUserIdsParEmails(JR_RESPONSABLES_EMAILS);
  await jrNotifier({ userIds: ids, type: "demande_joueur", titre, corps, lien: "/v3/logistique?onglet=demandes", demandeId, dedupe: cle });
}

export type JrDemandeInput = {
  type: DemandeType;
  dateArrivee: string;
  dateDepart: string;
  motif: string;
  observations: string;
  /** Séjour concerné (prolongation / modification / annulation) : vérifié côté serveur parmi les séjours du joueur. */
  sejourId?: string | null;
  details?: Record<string, string>;
};

const TYPES_HEB: DemandeType[] = ["hebergement", "prolongation", "modification_heb", "annulation_heb"];

/** Le nom, la catégorie et l'identité viennent du compte (jamais de la saisie). */
export async function creerDemandeAction(input: JrDemandeInput): Promise<JrResult> {
  if (!(await v3Peut("espace_joueur", "ajouter"))) return REFUS;
  const ctx = await jrContexte();
  if (!ctx.ready || !ctx.joueurId) return { ok: false, error: "Aucune fiche joueur n'est liée à ce compte. Contactez la logistique." };
  if (!(input.type in DEMANDE_TYPE_LABELS) || input.type === "modification_deplacement") return { ok: false, error: "Ce type de demande n'est pas disponible pour le moment." };

  const hebergement = TYPES_HEB.includes(input.type);
  let sejourRef: string | null = null;
  if (hebergement) {
    if (!ISO.test(input.dateArrivee) || !ISO.test(input.dateDepart)) return { ok: false, error: "Indiquez la date d'arrivée et la date de départ." };
    if (input.dateDepart <= input.dateArrivee) return { ok: false, error: "Le départ doit être après l'arrivée." };
    if (input.type === "hebergement" && input.dateArrivee < v3TodayISO()) return { ok: false, error: "La date d'arrivée ne peut pas être passée." };
    if (input.type === "hebergement" && !input.motif.trim()) return { ok: false, error: "Indiquez le motif du séjour." };
    // Règle des 48 h : en dessous, seule une demande à motif exceptionnel est acceptée (et signalée à la logistique).
    if (input.type === "hebergement" && hebHorsDelai(input.dateArrivee, v3TodayISO()) && !MOTIFS_HEB_EXCEPTION.includes(input.motif.trim()))
      return { ok: false, error: "Une chambre se demande au moins 48 h avant l'arrivée. En dessous, seuls un tournoi, un retour de compétition, une convocation ou une urgence médicale sont acceptés." };
    if (input.type === "hebergement" && hebHorsDelai(input.dateArrivee, v3TodayISO())) input.details = { ...(input.details ?? {}), urgent: "1" };
    if (input.type !== "hebergement") {
      const mes = await jrSejours();
      const trouve = mes.find((x) => x.sejourId === input.sejourId);
      if (!trouve) return { ok: false, error: "Choisissez le séjour concerné." };
      sejourRef = trouve.sejourId;
    }
  } else if (input.type === "billet") {
    const d = input.details ?? {};
    if (!d.villeDepart?.trim() || !d.destination?.trim()) return { ok: false, error: "Indiquez la ville de départ et la destination." };
    if (!ISO.test(d.dateAller ?? "") || d.dateAller < v3TodayISO()) return { ok: false, error: "Indiquez une date d'aller valide." };
    if (d.dateRetour && (!ISO.test(d.dateRetour) || d.dateRetour < d.dateAller)) return { ok: false, error: "Le retour doit être après l'aller." };
    if (!input.motif.trim()) return { ok: false, error: "Indiquez le motif du voyage." };
  } else if (input.type === "profil" && !(input.observations.trim() || input.details?.valeur)) {
    return { ok: false, error: "Précisez la modification demandée." };
  }

  try {
    const sb = await getSupabaseServerDataClient();
    // Anti-doublon : même demande encore ouverte
    const { data: deja } = await sb
      .from("app_jr_demandes")
      .select("id")
      .eq("joueur_id", ctx.joueurId)
      .eq("type", input.type)
      .in("statut", ["en_attente", "en_cours", "info_requise", "validee"])
      .eq("date_arrivee", hebergement ? input.dateArrivee : "1900-01-01")
      .eq("date_depart", hebergement ? input.dateDepart : "1900-01-01")
      .limit(1);
    if (input.type === "billet") {
      const { data: bil } = await sb.from("app_jr_demandes").select("id, details").eq("joueur_id", ctx.joueurId).eq("type", "billet").in("statut", ["en_attente", "en_cours", "info_requise", "validee"]);
      const dd = input.details ?? {};
      if ((bil ?? []).some((b) => (b.details as Record<string, string>)?.dateAller === dd.dateAller && (b.details as Record<string, string>)?.destination === dd.destination)) return { ok: false, error: "Une demande de billet identique est déjà en cours." };
    }
    if (hebergement && deja?.length) return { ok: false, error: "Une demande identique est déjà en cours de traitement." };

    const { data, error } = await sb
      .from("app_jr_demandes")
      .insert({
        joueur_id: ctx.joueurId,
        type: input.type,
        statut: "en_attente",
        date_arrivee: hebergement ? input.dateArrivee : null,
        date_depart: hebergement ? input.dateDepart : null,
        motif: input.motif.trim() || null,
        observations: input.observations.trim() || null,
        details: { ...(input.details ?? {}), ...(sejourRef ? { sejourId: sejourRef } : {}) },
      })
      .select("id")
      .single();
    if (error || !data) return { ok: false, error: error?.message.includes("row-level security") ? "Demande refusée par les permissions." : error?.message ?? "Demande non enregistrée." };

    const admin = createSupabaseAdminClient();
    const { data: j } = admin ? await admin.from("joueurs").select("prenom, nom").eq("id", ctx.joueurId).maybeSingle() : { data: null };
    const nom = j ? `${j.prenom ?? ""} ${String(j.nom ?? "").toUpperCase()}`.trim() : "Un joueur";
    await prevenirLogistique(`Nouvelle demande · ${DEMANDE_TYPE_LABELS[input.type]}`, `${nom} a envoyé une demande${input.type === "billet" ? ` (${input.details?.villeDepart} → ${input.details?.destination}, ${input.details?.dateAller})` : ""}${hebergement ? ` (${input.dateArrivee} → ${input.dateDepart}, ${nuitsEntre(input.dateArrivee, input.dateDepart)} nuit(s))` : ""}.`, data.id as string, `dem-new:${data.id}`);
    revalider();
    return { ok: true, error: null, id: data.id as string };
  } catch (e) {
    v3LogError("creerDemande", e instanceof Error ? e.message : String(e));
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function annulerDemandeAction(id: string): Promise<JrResult> {
  if (!(await v3Peut("espace_joueur", "modifier"))) return REFUS;
  try {
    const sb = await getSupabaseServerDataClient();
    const { error } = await sb.rpc("app_jr_annuler", { p_id: id });
    if (error) return { ok: false, error: /NON_ANNULABLE/.test(error.message) ? "Cette demande ne peut plus être annulée ici : contactez la logistique." : error.message };
    await prevenirLogistique("Demande annulée par le joueur", "Une demande a été annulée par le joueur.", id, `dem-annul:${id}`);
    revalider();
    return { ok: true, error: null, id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function repondreDemandeAction(id: string, texte: string): Promise<JrResult> {
  if (!(await v3Peut("espace_joueur", "modifier"))) return REFUS;
  if (!texte.trim()) return { ok: false, error: "Écrivez votre réponse." };
  try {
    const sb = await getSupabaseServerDataClient();
    const { error } = await sb.rpc("app_jr_repondre", { p_id: id, p_texte: texte.trim().slice(0, 2000) });
    if (error) return { ok: false, error: /INTROUVABLE/.test(error.message) ? "Demande introuvable." : error.message };
    await prevenirLogistique("Réponse du joueur", "Le joueur a répondu à une demande de précisions.", id, `dem-rep:${id}:${Date.now().toString(36).slice(0, 6)}`);
    revalider();
    return { ok: true, error: null, id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Marque lues des notifications du joueur (les siennes uniquement : RLS + filtre sur le compte). */
export async function marquerNotifsLuesAction(ids: { id: string; source: "jr" | "programme" }[] | "toutes"): Promise<JrResult> {
  const ctx = await jrContexte();
  if (!ctx.userId) return REFUS;
  try {
    const sb = await getSupabaseServerDataClient();
    const now = new Date().toISOString();
    const jr = ids === "toutes" ? undefined : ids.filter((x) => x.source === "jr").map((x) => x.id);
    const prog = ids === "toutes" ? undefined : ids.filter((x) => x.source === "programme").map((x) => x.id);
    let q1 = sb.from("app_jr_notifications").update({ lu: true, lu_at: now }).eq("user_id", ctx.userId).eq("lu", false);
    if (jr) q1 = jr.length ? q1.in("id", jr) : q1.in("id", ["00000000-0000-0000-0000-000000000000"]);
    await q1;
    let q2 = sb.from("app_notifications").update({ lu: true, lu_at: now }).eq("user_id", ctx.userId).eq("lu", false);
    if (prog) q2 = prog.length ? q2.in("id", prog) : q2.in("id", ["00000000-0000-0000-0000-000000000000"]);
    await q2;
    revalider();
    return { ok: true, error: null };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function compteurNonLuesAction(): Promise<number> {
  const ctx = await jrContexte();
  if (!ctx.userId) return 0;
  try {
    return await jrNonLues(ctx.userId);
  } catch {
    return 0;
  }
}

/** Téléphone : seule coordonnée modifiable librement. L'e-mail est la clé de liaison du compte : elle ne se change pas ici. */
export async function majContactAction(telephone: string): Promise<JrResult> {
  if (!(await v3Peut("espace_joueur", "modifier"))) return REFUS;
  const ctx = await jrContexte();
  if (!ctx.joueurId) return { ok: false, error: "Aucune fiche joueur liée à ce compte." };
  const tel = telephone.trim();
  if (tel && !/^[+\d][\d\s().-]{5,24}$/.test(tel)) return { ok: false, error: "Numéro de téléphone invalide." };
  const admin = createSupabaseAdminClient();
  if (!admin) return { ok: false, error: "Service indisponible." };
  const { error } = await admin.from("joueurs").update({ telephone: tel || null }).eq("id", ctx.joueurId);
  if (error) return { ok: false, error: error.message };
  revalider();
  return { ok: true, error: null };
}

/** Photo : image uniquement, 3 Mo max, enregistrée sous le dossier du joueur (identité tirée de la base). */
export async function majPhotoAction(formData: FormData): Promise<JrResult> {
  if (!(await v3Peut("espace_joueur", "modifier"))) return REFUS;
  const ctx = await jrContexte();
  if (!ctx.joueurId) return { ok: false, error: "Aucune fiche joueur liée à ce compte." };
  const file = formData.get("photo");
  if (!(file instanceof File) || !file.size) return { ok: false, error: "Choisissez une image." };
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return { ok: false, error: "Format accepté : JPEG, PNG ou WebP." };
  if (file.size > 3 * 1024 * 1024) return { ok: false, error: "Image trop lourde (3 Mo maximum)." };
  const admin = createSupabaseAdminClient();
  if (!admin) return { ok: false, error: "Service indisponible." };
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const chemin = `${ctx.joueurId}/profil-${Date.now()}.${ext}`;
  const up = await admin.storage.from("joueurs-photos").upload(chemin, new Uint8Array(await file.arrayBuffer()), { contentType: file.type, upsert: false });
  if (up.error) return { ok: false, error: up.error.message };
  const url = admin.storage.from("joueurs-photos").getPublicUrl(chemin).data.publicUrl;
  const { error } = await admin.from("joueurs").update({ photo_url: url }).eq("id", ctx.joueurId);
  if (error) return { ok: false, error: error.message };
  revalider();
  return { ok: true, error: null };
}
