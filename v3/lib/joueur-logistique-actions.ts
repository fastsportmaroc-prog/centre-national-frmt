"use server";

import { revalidatePath } from "next/cache";
import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { v3GetAcces } from "./acces.server";
import { v3LogError } from "./log";
import { jrNotifier, jrUserIdDuJoueur } from "./joueur-notif.server";
import { JR_BASE, type DemandeStatut } from "./joueur-types";
import { modifierDepartLigneAction, statutLigneAction } from "./logistique-actions";

export type JrLogResult = { ok: boolean; error: string | null; info?: string | null };
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Toutes les opérations : compte propriétaire uniquement (et la base le refuse aussi). */
async function garde(): Promise<{ ok: false; error: string } | { ok: true; userId: string; email: string | null }> {
  const a = await v3GetAcces();
  if (!a.proprietaire || !a.userId) return { ok: false, error: "Espace Logistique réservé au compte s.abderrazzaq." };
  return { ok: true, userId: a.userId, email: a.email };
}

function revalider() {
  revalidatePath("/v3/logistique");
  revalidatePath("/v3/hebergement");
  revalidatePath("/v3/presence");
  revalidatePath(JR_BASE, "layout");
}

type DemRow = { id: string; joueur_id: string; type: string; statut: DemandeStatut; date_arrivee: string | null; date_depart: string | null; details: Record<string, unknown> | null; lettre_ligne_id: string | null; sejour_id: string | null };

async function lire(id: string): Promise<DemRow | null> {
  const sb = await getSupabaseServerDataClient();
  const { data } = await sb.from("app_jr_demandes").select("id, joueur_id, type, statut, date_arrivee, date_depart, details, lettre_ligne_id, sejour_id").eq("id", id).maybeSingle();
  return (data as DemRow | null) ?? null;
}

async function prevenirJoueur(d: DemRow, titre: string, corps: string, cle: string) {
  const uid = await jrUserIdDuJoueur(d.joueur_id);
  if (!uid) return;
  await jrNotifier({ userIds: [uid], type: "demande", titre, corps, lien: `${JR_BASE}/demandes`, demandeId: d.id, dedupe: cle });
}

const AUTORISE: Record<string, DemandeStatut[]> = {
  en_attente: ["en_cours", "info_requise", "validee", "refusee"],
  en_cours: ["info_requise", "validee", "refusee"],
  info_requise: ["en_cours", "validee", "refusee"],
  validee: ["en_cours", "info_requise", "refusee", "confirmee"],
};

/** Prise en charge, demande de précisions, validation administrative ou refus — avec commentaire visible du joueur. */
export async function traiterDemandeAction(id: string, statut: "en_cours" | "info_requise" | "validee" | "refusee", commentaire: string): Promise<JrLogResult> {
  const g = await garde();
  if (!g.ok) return g;
  const d = await lire(id);
  if (!d) return { ok: false, error: "Demande introuvable." };
  if (!(AUTORISE[d.statut] ?? []).includes(statut)) return { ok: false, error: "Ce changement de statut n'est pas possible." };
  const texte = commentaire.trim();
  if ((statut === "info_requise" || statut === "refusee") && !texte) return { ok: false, error: statut === "refusee" ? "Indiquez le motif du refus." : "Précisez les informations demandées." };
  const sb = await getSupabaseServerDataClient();
  const up = await sb.from("app_jr_demandes").update({ statut, commentaire_logistique: texte || null, traite_par: g.userId, traite_le: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", id);
  if (up.error) return { ok: false, error: up.error.message };
  if (texte) await sb.from("app_jr_demande_messages").insert({ demande_id: id, auteur: "logistique", texte });
  const titres: Record<string, string> = { en_cours: "Demande prise en charge", info_requise: "Informations complémentaires demandées", validee: "Demande validée", refusee: "Demande refusée" };
  await prevenirJoueur(d, titres[statut]!, statut === "validee" ? "Votre demande est acceptée. La confirmation de la chambre suivra." : "Ouvrez « Mes demandes » pour le détail.", `dem:${id}:${statut}:${Date.now().toString(36).slice(0, 7)}`);
  revalider();
  return { ok: true, error: null };
}

/**
 * Ajoute des demandes d'hébergement validées à une lettre BROUILLON (en groupe possible).
 * Aucune présence ni dépense n'est créée tant que la lettre n'est pas validée dans Logistique.
 */
export async function ajouterALettreAction(demandeIds: string[], lettreId: string | null, etablissementId: string | null): Promise<JrLogResult> {
  const g = await garde();
  if (!g.ok) return g;
  if (!demandeIds.length) return { ok: false, error: "Sélectionnez au moins une demande." };
  const sb = await getSupabaseServerDataClient();
  let cible = lettreId;
  let tarif = 500;
  let typeChambre = "individuelle";
  if (cible) {
    const { data: l } = await sb.from("app_log_lettres").select("id, statut, etablissement_id").eq("id", cible).single();
    if (!l) return { ok: false, error: "Lettre introuvable." };
    if (l.statut !== "brouillon") return { ok: false, error: "Choisissez une lettre en brouillon (une lettre validée ne se modifie pas ici)." };
    etablissementId = (l.etablissement_id as string | null) ?? etablissementId;
  }
  if (etablissementId) {
    const { data: e } = await sb.from("app_log_etablissements").select("tarif_defaut").eq("id", etablissementId).single();
    if (e?.tarif_defaut != null) tarif = Number(e.tarif_defaut);
  }
  const lignes: DemRow[] = [];
  for (const id of demandeIds) {
    const d = await lire(id);
    if (!d || d.type !== "hebergement") return { ok: false, error: "Seules les demandes de chambre peuvent alimenter une lettre." };
    if (d.statut !== "validee") return { ok: false, error: "Validez d'abord la demande." };
    if (d.lettre_ligne_id) return { ok: false, error: "Une demande est déjà rattachée à une lettre." };
    if (!d.date_arrivee || !d.date_depart) return { ok: false, error: "Dates manquantes." };
    lignes.push(d);
  }
  if (!cible) {
    const { data: ref, error: refErr } = await sb.rpc("app_log_prochaine_reference", { p_date: null });
    if (refErr || !ref) return { ok: false, error: refErr?.message ?? "Référence impossible." };
    const ins = await sb.from("app_log_lettres").insert({ reference: ref as string, statut: "brouillon", date_lettre: new Date().toISOString().slice(0, 10), etablissement_id: etablissementId, objet: "Demandes joueurs — espace joueur", updated_at: new Date().toISOString() }).select("id").single();
    if (ins.error || !ins.data) return { ok: false, error: ins.error?.message ?? "Création de la lettre impossible." };
    cible = ins.data.id as string;
  }
  const { count } = await sb.from("app_log_lettre_lignes").select("id", { count: "exact", head: true }).eq("lettre_id", cible);
  let ordre = count ?? 0;
  for (const d of lignes) {
    const ins = await sb.from("app_log_lettre_lignes").insert({
      lettre_id: cible, ordre: ordre++, beneficiaire_type: "joueur", joueur_id: d.joueur_id, qualite: "Joueur", date_arrivee: d.date_arrivee, date_depart: d.date_depart,
      type_chambre: typeChambre, prix_nuit: tarif, statut: "active", updated_at: new Date().toISOString(),
    }).select("id").single();
    if (ins.error || !ins.data) return { ok: false, error: ins.error?.message ?? "Ajout à la lettre impossible." };
    await sb.from("app_jr_demandes").update({ lettre_ligne_id: ins.data.id, updated_at: new Date().toISOString() }).eq("id", d.id);
  }
  await sb.from("app_log_journal").insert({ lettre_id: cible, action: "demandes_joueurs", detail: { demandes: demandeIds } });
  revalider();
  return { ok: true, error: null, info: "Ajouté à la lettre en brouillon. Validez la lettre pour enregistrer le séjour." };
}

export type AccesInput = { etablissement: string; chambre: string; code: string; consignes: string };

/**
 * Confirmation de la réservation + chambre/code SAISIS par le responsable (jamais générés).
 * Exige une lettre validée (donc un séjour réel). Notification sans chambre ni code.
 */
export async function confirmerHebergementAction(id: string, a: AccesInput): Promise<JrLogResult> {
  const g = await garde();
  if (!g.ok) return g;
  const d = await lire(id);
  if (!d || d.type !== "hebergement") return { ok: false, error: "Demande introuvable." };
  if (!["validee", "confirmee"].includes(d.statut)) return { ok: false, error: "Validez d'abord la demande." };
  if (!d.date_arrivee || !d.date_depart || !ISO.test(d.date_arrivee)) return { ok: false, error: "Dates manquantes." };
  if (!a.etablissement.trim()) return { ok: false, error: "Indiquez l'établissement." };
  if (!a.chambre.trim()) return { ok: false, error: "Indiquez le numéro de chambre." };
  const sb = await getSupabaseServerDataClient();
  let sejourId: string | null = d.sejour_id;
  if (d.lettre_ligne_id) {
    const { data: l } = await sb.from("app_log_lettre_lignes").select("sejour_id, app_log_lettres(statut)").eq("id", d.lettre_ligne_id).single();
    const st = (l?.app_log_lettres as unknown as { statut?: string } | null)?.statut;
    if (!st || !["validee", "envoyee", "confirmee"].includes(st)) return { ok: false, error: "Validez d'abord la lettre d'hébergement liée à cette demande." };
    sejourId = (l?.sejour_id as string | null) ?? sejourId;
  } else {
    return { ok: false, error: "Rattachez d'abord la demande à une lettre d'hébergement." };
  }
  const { data: ex } = await sb.from("app_jr_acces_heb").select("id, chambre, code_acces, etablissement, consignes, version").eq("demande_id", id).maybeSingle();
  const code = a.code.trim() || null;
  const modifie = ex && (ex.chambre !== (a.chambre.trim() || null) || (ex.code_acces ?? null) !== code || (ex.etablissement ?? "") !== a.etablissement.trim());
  const row = { joueur_id: d.joueur_id, demande_id: id, sejour_id: sejourId, etablissement: a.etablissement.trim(), chambre: a.chambre.trim(), code_acces: code, consignes: a.consignes.trim() || null, date_arrivee: d.date_arrivee, date_depart: d.date_depart, updated_by: g.userId, updated_at: new Date().toISOString() };
  const res = ex
    ? await sb.from("app_jr_acces_heb").update({ ...row, version: modifie ? Number(ex.version ?? 1) + 1 : Number(ex.version ?? 1) }).eq("id", ex.id as string)
    : await sb.from("app_jr_acces_heb").insert({ ...row, version: 1 });
  if (res.error) return { ok: false, error: res.error.message };
  const nouvelle = d.statut !== "confirmee";
  if (nouvelle) await sb.from("app_jr_demandes").update({ statut: "confirmee", sejour_id: sejourId, traite_par: g.userId, traite_le: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", id);
  if (nouvelle) await prevenirJoueur(d, "Réservation confirmée", "Votre chambre est confirmée. Ouvrez l'application pour voir votre accès.", `heb-conf:${id}`);
  else if (modifie) await prevenirJoueur(d, "Votre accès a été mis à jour", "Ouvrez l'application pour voir la mise à jour.", `heb-maj:${id}:v${Number(ex?.version ?? 1) + 1}`);
  revalider();
  return { ok: true, error: null };
}

/** Prolongation / annulation validées : appliquées au séjour existant (ligne de lettre), puis demande finalisée. */
export async function appliquerDemandeSejourAction(id: string): Promise<JrLogResult> {
  const g = await garde();
  if (!g.ok) return g;
  const d = await lire(id);
  if (!d) return { ok: false, error: "Demande introuvable." };
  if (d.statut !== "validee") return { ok: false, error: "Validez d'abord la demande." };
  const sejourId = (d.details?.sejourId as string | undefined) ?? d.sejour_id;
  if (!sejourId) return { ok: false, error: "Séjour concerné introuvable." };
  const sb = await getSupabaseServerDataClient();
  const { data: l } = await sb.from("app_log_lettre_lignes").select("id").eq("sejour_id", sejourId).limit(1).maybeSingle();
  if (!l) return { ok: false, error: "Ce séjour n'est rattaché à aucune lettre : modifiez-le directement dans l'Hébergement." };
  if (d.type === "prolongation") {
    if (!d.date_depart) return { ok: false, error: "Nouvelle date de départ manquante." };
    const r = await modifierDepartLigneAction(l.id as string, d.date_depart);
    if (!r.ok) return { ok: false, error: r.error };
    await sb.from("app_jr_acces_heb").update({ date_depart: d.date_depart, updated_at: new Date().toISOString() }).eq("sejour_id", sejourId);
  } else if (d.type === "annulation_heb") {
    const r = await statutLigneAction(l.id as string, "annulee");
    if (!r.ok) return { ok: false, error: r.error };
  } else return { ok: false, error: "Une modification de séjour se traite à la main dans les lettres (dates et chambre)." };
  await sb.from("app_jr_demandes").update({ statut: "confirmee", sejour_id: sejourId, traite_par: g.userId, traite_le: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", id);
  await prevenirJoueur(d, d.type === "prolongation" ? "Prolongation confirmée" : "Séjour annulé", "Ouvrez l'application pour le détail.", `sej:${id}`);
  revalider();
  return { ok: true, error: null };
}

export async function marquerDemandeFinaliseeAction(id: string): Promise<JrLogResult> {
  const g = await garde();
  if (!g.ok) return g;
  const d = await lire(id);
  if (!d) return { ok: false, error: "Demande introuvable." };
  if (d.statut !== "validee" || (d.type !== "profil" && d.type !== "modification_heb" && d.type !== "billet")) return { ok: false, error: "Action indisponible pour cette demande." };
  const sb = await getSupabaseServerDataClient();
  const { error } = await sb.from("app_jr_demandes").update({ statut: "confirmee", traite_par: g.userId, traite_le: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", id);
  if (error) {
    v3LogError("finaliser", error.message);
    return { ok: false, error: error.message };
  }
  await prevenirJoueur(d, "Demande traitée", "Votre demande a été prise en compte.", `fin:${id}`);
  revalider();
  return { ok: true, error: null };
}
