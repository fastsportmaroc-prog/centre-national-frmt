"use server";

import { revalidatePath } from "next/cache";
import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { v3LogError } from "./log";
import { logEstProprietaire, loadLogistique } from "./logistique.server";
import { genererLettreHebergementPdf, logNomFichierLettre } from "./logistique-pdf.server";
import { releverBilletsZalagh } from "./logistique-gmail.server";
import { synchroniserLettreHebergement } from "./logistique-sync.server";
import { logNuits, type LogStatutLettre } from "./logistique-types";

export type LogResult = { ok: boolean; error: string | null; id?: string | null; info?: string | null };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const REFUS: LogResult = { ok: false, error: "Espace Logistique réservé au compte s.abderrazzaq." };

async function garde(): Promise<LogResult | null> {
  return (await logEstProprietaire()) ? null : REFUS;
}

function revalider() {
  revalidatePath("/v3/logistique");
  revalidatePath("/v3/hebergement");
  revalidatePath("/v3/presence");
}

function personneCols(type: "joueur" | "staff", key: string, nomLibre: string) {
  const [k, id] = key.includes(":") ? [key.slice(0, 1), key.slice(2)] : ["", ""];
  return {
    joueur_id: k === "j" && id ? id : null,
    entraineur_id: k === "e" && id ? id : null,
    nom_libre: (k === "j" || k === "e") && id ? null : nomLibre.trim() || null,
    beneficiaire_type: k === "j" ? "joueur" : k === "e" ? "staff" : type,
  };
}

async function journal(lettreId: string | null, action: string, detail: Record<string, unknown> = {}) {
  const sb = await getSupabaseServerDataClient();
  await sb.from("app_log_journal").insert({ lettre_id: lettreId, action, detail });
}

async function synchroniser(lettreId: string): Promise<string | null> {
  const sb = await getSupabaseServerDataClient();
  const { error } = await sb.rpc("app_log_lettre_sync", { p_lettre: lettreId });
  if (!error) return null;
  v3LogError("app_log_lettre_sync", error.message);
  // La fonction SQL en base écrit encore des colonnes générées : l'application alimente l'Hébergement elle-même.
  const local = await synchroniserLettreHebergement(lettreId);
  if (local) v3LogError("synchroniserLettreHebergement", local);
  return local;
}

// =================================================================== Lettres

export type LogLigneInput = {
  id?: string | null;
  beneficiaireType: "joueur" | "staff";
  personneKey: string; // "j:<id>" | "e:<id>" | "" (nom libre)
  nomLibre: string;
  qualite: string;
  dateArrivee: string;
  dateDepart: string;
  typeChambre: "individuelle" | "double";
  prixNuit: number;
  observations: string;
  statut: "active" | "annulee";
};

export type LogLettreInput = {
  id?: string | null;
  etablissementId: string | null;
  dateLettre: string;
  objet: string;
  afficherTarifs: boolean;
  observations: string;
  notesInternes: string;
  emailDestinataire: string;
  lignes: LogLigneInput[];
};

function controlerLignes(lignes: LogLigneInput[]): string | null {
  if (!lignes.length) return "Ajoutez au moins une personne.";
  const vus: { cle: string; a: string; b: string }[] = [];
  for (const [i, l] of lignes.entries()) {
    const rang = `Ligne ${i + 1}`;
    if (!l.personneKey && !l.nomLibre.trim()) return `${rang} : choisissez une personne ou saisissez un nom.`;
    if (!ISO.test(l.dateArrivee) || !ISO.test(l.dateDepart)) return `${rang} : dates d'arrivée et de départ obligatoires.`;
    if (l.dateDepart <= l.dateArrivee) return `${rang} : le départ doit être après l'arrivée (au moins une nuitée).`;
    if (!(Number(l.prixNuit) >= 0)) return `${rang} : tarif par nuitée invalide.`;
    if (l.statut === "annulee") continue;
    const cle = l.personneKey || `l:${l.nomLibre.trim().toLowerCase()}`;
    const doublon = vus.find((v) => v.cle === cle && v.a < l.dateDepart && l.dateArrivee < v.b);
    if (doublon) return `${rang} : cette personne figure déjà dans la lettre sur des dates qui se chevauchent.`;
    vus.push({ cle, a: l.dateArrivee, b: l.dateDepart });
  }
  return null;
}

export async function prochaineReferenceAction(dateLettre: string): Promise<string | null> {
  if (await garde()) return null;
  const sb = await getSupabaseServerDataClient();
  const { data } = await sb.rpc("app_log_prochaine_reference", { p_date: ISO.test(dateLettre) ? dateLettre : null });
  return (data as string | null) ?? null;
}

export async function saveLettreAction(input: LogLettreInput): Promise<LogResult> {
  const refus = await garde();
  if (refus) return refus;
  if (!ISO.test(input.dateLettre)) return { ok: false, error: "Date de la lettre invalide." };
  const erreur = controlerLignes(input.lignes);
  if (erreur) return { ok: false, error: erreur };

  const sb = await getSupabaseServerDataClient();
  let lettreId = input.id ?? null;
  let statut: LogStatutLettre = "brouillon";
  const entete = {
    etablissement_id: input.etablissementId,
    date_lettre: input.dateLettre,
    objet: input.objet.trim() || null,
    afficher_tarifs: input.afficherTarifs,
    observations: input.observations.trim() || null,
    notes_internes: input.notesInternes.trim() || null,
    email_destinataire: input.emailDestinataire.trim() || null,
    updated_at: new Date().toISOString(),
  };

  if (lettreId) {
    const { data: cur, error } = await sb.from("app_log_lettres").select("statut").eq("id", lettreId).single();
    if (error || !cur) return { ok: false, error: "Lettre introuvable." };
    statut = cur.statut as LogStatutLettre;
    if (statut === "annulee") return { ok: false, error: "Une lettre annulée ne peut plus être modifiée." };
    const up = await sb.from("app_log_lettres").update(entete).eq("id", lettreId);
    if (up.error) return { ok: false, error: up.error.message };
  } else {
    const { data: ref, error: refErr } = await sb.rpc("app_log_prochaine_reference", { p_date: input.dateLettre });
    if (refErr || !ref) return { ok: false, error: refErr?.message ?? "Référence impossible." };
    const ins = await sb
      .from("app_log_lettres")
      .insert({ ...entete, reference: ref as string, statut: "brouillon" })
      .select("id")
      .single();
    if (ins.error || !ins.data) return { ok: false, error: ins.error?.message ?? "Création impossible." };
    lettreId = ins.data.id as string;
  }

  // Lignes existantes : une ligne retirée d'une lettre active est annulée (historique conservé), pas supprimée.
  const { data: existantes } = await sb.from("app_log_lettre_lignes").select("id, sejour_id").eq("lettre_id", lettreId);
  const gardees = new Set(input.lignes.map((l) => l.id).filter(Boolean) as string[]);
  for (const ex of existantes ?? []) {
    if (gardees.has(ex.id as string)) continue;
    if (statut === "brouillon" && !ex.sejour_id) {
      await sb.from("app_log_lettre_lignes").delete().eq("id", ex.id as string);
    } else {
      await sb.from("app_log_lettre_lignes").update({ statut: "annulee", updated_at: new Date().toISOString() }).eq("id", ex.id as string);
    }
  }

  for (const [ordre, l] of input.lignes.entries()) {
    const row = {
      lettre_id: lettreId,
      ordre,
      ...personneCols(l.beneficiaireType, l.personneKey, l.nomLibre),
      qualite: l.qualite.trim() || null,
      date_arrivee: l.dateArrivee,
      date_depart: l.dateDepart,
      type_chambre: l.typeChambre,
      prix_nuit: Number(l.prixNuit) || 0,
      observations: l.observations.trim() || null,
      statut: l.statut,
      updated_at: new Date().toISOString(),
    };
    const res = l.id
      ? await sb.from("app_log_lettre_lignes").update(row).eq("id", l.id).eq("lettre_id", lettreId)
      : await sb.from("app_log_lettre_lignes").insert(row);
    if (res.error) return { ok: false, error: `Ligne ${ordre + 1} : ${res.error.message}`, id: lettreId };
  }

  await journal(lettreId, input.id ? "modification" : "creation", { lignes: input.lignes.length });
  const syncErr = await synchroniser(lettreId);
  revalider();
  if (syncErr) return { ok: false, error: `Enregistrée, mais synchronisation impossible : ${syncErr}`, id: lettreId };
  return { ok: true, error: null, id: lettreId };
}

const TRANSITIONS: Record<LogStatutLettre, LogStatutLettre[]> = {
  brouillon: ["validee", "annulee"],
  validee: ["brouillon", "envoyee", "confirmee", "annulee"],
  envoyee: ["validee", "confirmee", "annulee"],
  confirmee: ["envoyee", "annulee"],
  annulee: ["brouillon"],
};

export async function changerStatutLettreAction(id: string, statut: LogStatutLettre): Promise<LogResult> {
  const refus = await garde();
  if (refus) return refus;
  const sb = await getSupabaseServerDataClient();
  const { data: cur } = await sb.from("app_log_lettres").select("statut, reference").eq("id", id).single();
  if (!cur) return { ok: false, error: "Lettre introuvable." };
  const de = cur.statut as LogStatutLettre;
  if (de === statut) return { ok: true, error: null, id };
  if (!TRANSITIONS[de].includes(statut)) return { ok: false, error: `Passage « ${de} » → « ${statut} » non autorisé.` };
  if (statut !== "brouillon" && statut !== "annulee") {
    const { count } = await sb.from("app_log_lettre_lignes").select("id", { count: "exact", head: true }).eq("lettre_id", id).eq("statut", "active");
    if (!count) return { ok: false, error: "La lettre ne contient aucune personne active." };
  }
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { statut, updated_at: now };
  if (statut === "validee") patch.validee_le = now;
  if (statut === "envoyee") patch.envoyee_le = now;
  const up = await sb.from("app_log_lettres").update(patch).eq("id", id);
  if (up.error) return { ok: false, error: up.error.message };
  await journal(id, "statut", { de, vers: statut });
  const syncErr = await synchroniser(id);
  revalider();
  if (syncErr) return { ok: false, error: `Statut changé, synchronisation impossible : ${syncErr}`, id };
  return { ok: true, error: null, id };
}

/** Prolongation (ou raccourcissement) d'un séjour : met à jour la ligne, l'Hébergement et l'Effectif. */
export async function modifierDepartLigneAction(ligneId: string, nouveauDepart: string): Promise<LogResult> {
  const refus = await garde();
  if (refus) return refus;
  if (!ISO.test(nouveauDepart)) return { ok: false, error: "Date invalide." };
  const sb = await getSupabaseServerDataClient();
  const { data: l } = await sb.from("app_log_lettre_lignes").select("lettre_id, date_arrivee, date_depart").eq("id", ligneId).single();
  if (!l) return { ok: false, error: "Ligne introuvable." };
  if (nouveauDepart <= String(l.date_arrivee)) return { ok: false, error: "Le départ doit être après l'arrivée." };
  const up = await sb.from("app_log_lettre_lignes").update({ date_depart: nouveauDepart, updated_at: new Date().toISOString() }).eq("id", ligneId);
  if (up.error) return { ok: false, error: up.error.message };
  await journal(String(l.lettre_id), nouveauDepart > String(l.date_depart) ? "prolongation" : "raccourcissement", {
    ligne: ligneId,
    de: l.date_depart,
    vers: nouveauDepart,
    nuits: logNuits(String(l.date_arrivee), nouveauDepart),
  });
  const syncErr = await synchroniser(String(l.lettre_id));
  revalider();
  return syncErr ? { ok: false, error: syncErr } : { ok: true, error: null };
}

export async function statutLigneAction(ligneId: string, statut: "active" | "annulee"): Promise<LogResult> {
  const refus = await garde();
  if (refus) return refus;
  const sb = await getSupabaseServerDataClient();
  const { data: l } = await sb.from("app_log_lettre_lignes").select("lettre_id").eq("id", ligneId).single();
  if (!l) return { ok: false, error: "Ligne introuvable." };
  const up = await sb.from("app_log_lettre_lignes").update({ statut, updated_at: new Date().toISOString() }).eq("id", ligneId);
  if (up.error) return { ok: false, error: up.error.message };
  await journal(String(l.lettre_id), statut === "annulee" ? "annulation_ligne" : "reactivation_ligne", { ligne: ligneId });
  const syncErr = await synchroniser(String(l.lettre_id));
  revalider();
  return syncErr ? { ok: false, error: syncErr } : { ok: true, error: null };
}

/** Suppression : uniquement un brouillon jamais synchronisé. Sinon, utiliser l'annulation. */
export async function supprimerBrouillonAction(id: string): Promise<LogResult> {
  const refus = await garde();
  if (refus) return refus;
  const sb = await getSupabaseServerDataClient();
  const { data: cur } = await sb.from("app_log_lettres").select("statut, importee").eq("id", id).single();
  if (!cur) return { ok: false, error: "Lettre introuvable." };
  if (cur.statut !== "brouillon" || cur.importee) return { ok: false, error: "Seul un brouillon peut être supprimé ; annulez la lettre à la place." };
  const { count } = await sb.from("app_log_lettre_lignes").select("id", { count: "exact", head: true }).eq("lettre_id", id).not("sejour_id", "is", null);
  if (count) return { ok: false, error: "Cette lettre a déjà alimenté l'Hébergement ; annulez-la à la place." };
  const del = await sb.from("app_log_lettres").delete().eq("id", id);
  if (del.error) return { ok: false, error: del.error.message };
  revalider();
  return { ok: true, error: null };
}

export async function pdfLettreAction(id: string): Promise<{ ok: boolean; error: string | null; base64?: string; filename?: string }> {
  if (await garde()) return REFUS;
  const load = await loadLogistique();
  const lettre = load.lettres.find((l) => l.id === id);
  if (!lettre) return { ok: false, error: "Lettre introuvable." };
  if (!lettre.lignes.some((l) => l.statut === "active")) return { ok: false, error: "Aucune personne active dans la lettre." };
  try {
    const etab = load.etablissements.find((e) => e.id === lettre.etablissementId) ?? null;
    const bytes = genererLettreHebergementPdf(lettre, etab, { signatureNom: load.signature.nom, signatureTitre: load.signature.titre });
    return { ok: true, error: null, base64: Buffer.from(bytes).toString("base64"), filename: logNomFichierLettre(lettre) };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    v3LogError("pdfLettreAction", msg);
    return { ok: false, error: msg };
  }
}

// =================================================================== Établissements

export type LogEtablissementInput = {
  id?: string | null;
  nom: string;
  ville: string;
  adresse: string;
  destinataire: string;
  email: string;
  telephone: string;
  contact: string;
  tarifDefaut: number;
  actif: boolean;
};

export async function saveEtablissementAction(input: LogEtablissementInput): Promise<LogResult> {
  const refus = await garde();
  if (refus) return refus;
  if (!input.nom.trim()) return { ok: false, error: "Nom obligatoire." };
  const sb = await getSupabaseServerDataClient();
  const row = {
    nom: input.nom.trim(),
    ville: input.ville.trim() || null,
    adresse: input.adresse.trim() || null,
    destinataire: input.destinataire.trim() || null,
    email: input.email.trim() || null,
    telephone: input.telephone.trim() || null,
    contact: input.contact.trim() || null,
    tarif_defaut: Number(input.tarifDefaut) || 0,
    actif: input.actif,
    updated_at: new Date().toISOString(),
  };
  const res = input.id
    ? await sb.from("app_log_etablissements").update(row).eq("id", input.id)
    : await sb.from("app_log_etablissements").insert(row);
  if (res.error) return { ok: false, error: res.error.message };
  revalider();
  return { ok: true, error: null };
}

export async function saveMessagerieAction(input: { fournisseur: string; adresse: string; filtre: string }): Promise<LogResult> {
  const refus = await garde();
  if (refus) return refus;
  const sb = await getSupabaseServerDataClient();
  const actuel = await sb.from("app_log_parametres").select("valeur").eq("cle", "messagerie").maybeSingle();
  const deja = (actuel.data?.valeur ?? {}) as { connectee?: boolean; note?: string };
  const res = await sb.from("app_log_parametres").upsert({
    cle: "messagerie",
    valeur: {
      connectee: Boolean(deja.connectee),
      fournisseur: input.fournisseur || null,
      adresse: input.adresse.trim() || null,
      filtre: input.filtre.trim() || null,
      note: deja.connectee ? (deja.note ?? "Connectée") : "Préparé — non connecté",
    },
    updated_at: new Date().toISOString(),
  });
  if (res.error) return { ok: false, error: res.error.message };
  revalider();
  return { ok: true, error: null };
}

/** Relève les e-mails Zalagh Voyages de s.abderrazzaq@frmt.ma et propose les vols à validation. */
export async function releverBilletsZalaghAction(): Promise<LogResult> {
  const refus = await garde();
  if (refus) return refus;
  try {
    const r = await releverBilletsZalagh();
    revalider();
    return {
      ok: true,
      error: null,
      info: `${r.crees} billet(s) proposé(s) à validation, ${r.misAJour} complété(s) (prix / billet émis), ${r.ignores} déjà connu(s), ${r.sansVol} message(s) sans vol reconnu.`,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    v3LogError("releverBilletsZalagh", msg);
    return { ok: false, error: msg };
  }
}

export async function saveSignatureAction(input: { nom: string; titre: string }): Promise<LogResult> {
  const refus = await garde();
  if (refus) return refus;
  if (!input.nom.trim() || !input.titre.trim()) return { ok: false, error: "Nom et titre du signataire obligatoires." };
  const sb = await getSupabaseServerDataClient();
  const res = await sb.from("app_log_parametres").upsert({ cle: "signature", valeur: { nom: input.nom.trim(), titre: input.titre.trim() }, updated_at: new Date().toISOString() });
  if (res.error) return { ok: false, error: res.error.message };
  revalider();
  return { ok: true, error: null };
}

// =================================================================== Billets d'avion

export type LogBilletInput = {
  id?: string | null;
  beneficiaireType: "joueur" | "staff";
  personneKey: string;
  nomLibre: string;
  nomPassager: string;
  sens: "aller" | "retour" | "autre";
  dateVol: string;
  heureDepart: string;
  heureArrivee: string;
  numeroVol: string;
  compagnie: string;
  origine: string;
  destination: string;
  pnr: string;
  source: "manuel" | "email" | "import";
  emailSujet: string;
  notes: string;
  utiliserPourPresence: boolean;
  statut: "a_valider" | "valide" | "rejete";
  prixTtc: string;
  prixParPersonne: boolean;
  numeroBillet: string;
  billetEmis: boolean;
  paiementStatut: "a_payer" | "partiel" | "paye";
  payeLe: string;
  montantPaye: string;
  extrait?: unknown;
};

function nombreOuNull(v: string): number | null {
  const x = Number(String(v ?? "").replace(/\s/g, "").replace(",", "."));
  return String(v ?? "").trim() !== "" && Number.isFinite(x) && x >= 0 ? x : null;
}

function billetRow(b: LogBilletInput) {
  const p = personneCols(b.beneficiaireType, b.personneKey, b.nomLibre);
  return {
    ...p,
    nom_libre: p.joueur_id || p.entraineur_id ? null : b.nomLibre.trim() || null,
    nom_passager: b.nomPassager.trim() || null,
    sens: b.sens,
    date_vol: ISO.test(b.dateVol) ? b.dateVol : null,
    heure_depart: /^\d{2}:\d{2}$/.test(b.heureDepart) ? b.heureDepart : null,
    heure_arrivee: /^\d{2}:\d{2}$/.test(b.heureArrivee) ? b.heureArrivee : null,
    numero_vol: b.numeroVol.trim().toUpperCase() || null,
    compagnie: b.compagnie.trim() || null,
    origine: b.origine.trim().toUpperCase() || null,
    destination: b.destination.trim().toUpperCase() || null,
    pnr: b.pnr.trim().toUpperCase() || null,
    source: b.source,
    email_sujet: b.emailSujet.trim() || null,
    notes: b.notes.trim() || null,
    utiliser_pour_presence: b.utiliserPourPresence,
    statut: b.statut,
    prix_ttc: nombreOuNull(b.prixTtc),
    prix_par_personne: b.prixParPersonne,
    numero_billet: b.numeroBillet.trim() || null,
    billet_emis: b.billetEmis,
    paiement_statut: b.paiementStatut === "paye" || b.paiementStatut === "partiel" ? b.paiementStatut : "a_payer",
    paye_le: ISO.test(b.payeLe) ? b.payeLe : null,
    montant_paye: nombreOuNull(b.montantPaye),
    ...(b.extrait !== undefined ? { extrait: b.extrait } : {}),
    updated_at: new Date().toISOString(),
  };
}

export async function saveBilletsAction(billets: LogBilletInput[]): Promise<LogResult> {
  const refus = await garde();
  if (refus) return refus;
  if (!billets.length) return { ok: false, error: "Aucun billet." };
  const sb = await getSupabaseServerDataClient();
  for (const b of billets) {
    if (b.statut === "valide" && !ISO.test(b.dateVol)) return { ok: false, error: "Un billet validé doit avoir une date de vol." };
    if (b.statut === "valide" && !b.personneKey && !b.nomLibre.trim()) return { ok: false, error: "Rattachez le billet à une personne avant de le valider." };
    const res = b.id
      ? await sb.from("app_log_billets").update(billetRow(b)).eq("id", b.id)
      : await sb.from("app_log_billets").insert(billetRow(b));
    if (res.error) return { ok: false, error: res.error.message };
  }
  const err = await recalculerPresencesBillets();
  revalider();
  return err ? { ok: false, error: err } : { ok: true, error: null };
}

export async function supprimerBilletAction(id: string): Promise<LogResult> {
  const refus = await garde();
  if (refus) return refus;
  const sb = await getSupabaseServerDataClient();
  await sb.from("app_presences").delete().eq("billet_id", id).eq("source", "billet");
  const del = await sb.from("app_log_billets").delete().eq("id", id);
  if (del.error) return { ok: false, error: del.error.message };
  const err = await recalculerPresencesBillets();
  revalider();
  return err ? { ok: false, error: err } : { ok: true, error: null };
}

/**
 * Coachs / staff non hébergés : période prévisionnelle = vol aller (arrivée au Maroc) → vol retour suivant.
 * Seuls les billets validés et marqués « utiliser pour la présence » comptent.
 * Une présence ajustée à la main (source « manuel ») n'est plus écrasée.
 * Les joueurs hébergés restent pilotés par leurs lettres d'hébergement.
 */
async function recalculerPresencesBillets(): Promise<string | null> {
  const sb = await getSupabaseServerDataClient();
  const { data: billets, error } = await sb
    .from("app_log_billets")
    .select("id, beneficiaire_type, joueur_id, entraineur_id, nom_libre, sens, date_vol")
    .eq("statut", "valide")
    .eq("utiliser_pour_presence", true)
    .not("date_vol", "is", null)
    .order("date_vol");
  if (error) return error.message;
  const parPersonne = new Map<string, typeof billets>();
  for (const b of billets ?? []) {
    const k = b.joueur_id ? `j:${b.joueur_id}` : b.entraineur_id ? `e:${b.entraineur_id}` : b.nom_libre ? `l:${String(b.nom_libre).toLowerCase()}` : "";
    if (!k) continue;
    parPersonne.set(k, [...(parPersonne.get(k) ?? []), b]);
  }
  const voulues = new Map<string, Record<string, unknown>>(); // billet aller id -> présence
  for (const liste of parPersonne.values()) {
    const tri = (liste ?? []).sort((a, b) => String(a.date_vol).localeCompare(String(b.date_vol)));
    for (let i = 0; i < tri.length; i++) {
      const a = tri[i]!;
      if (a.sens !== "aller") continue;
      const retour = tri.slice(i + 1).find((x) => x.sens === "retour");
      voulues.set(String(a.id), {
        type: a.beneficiaire_type,
        joueur_id: a.joueur_id,
        entraineur_id: a.entraineur_id,
        nom_libre: a.joueur_id || a.entraineur_id ? null : a.nom_libre,
        fonction: a.beneficiaire_type === "staff" ? "Coach" : null,
        date_arrivee: a.date_vol,
        date_depart: retour?.date_vol ?? null,
        note: "Selon billet d'avion",
        source: "billet",
        billet_id: a.id,
      });
    }
  }
  const { data: existantes } = await sb.from("app_presences").select("id, billet_id, source").not("billet_id", "is", null);
  for (const ex of existantes ?? []) {
    if (ex.source !== "billet") continue; // ajustée à la main : conservée
    if (!voulues.has(String(ex.billet_id))) await sb.from("app_presences").delete().eq("id", ex.id as string);
  }
  const manuelles = new Set((existantes ?? []).filter((e) => e.source !== "billet").map((e) => String(e.billet_id)));
  for (const [billetId, row] of voulues) {
    if (manuelles.has(billetId)) continue;
    const ex = (existantes ?? []).find((e) => String(e.billet_id) === billetId);
    const res = ex
      ? await sb.from("app_presences").update({ ...row, updated_at: new Date().toISOString() }).eq("id", ex.id as string)
      : await sb.from("app_presences").insert(row);
    if (res.error) return res.error.message;
  }
  return null;
}

// =================================================================== Présences (personnes non hébergées)

export type LogPresenceInput = {
  id?: string | null;
  type: "joueur" | "staff";
  personneKey: string;
  nomLibre: string;
  fonction: string;
  dateArrivee: string;
  dateDepart: string;
  note: string;
};

export async function savePresenceLogAction(input: LogPresenceInput): Promise<LogResult> {
  const refus = await garde();
  if (refus) return refus;
  if (!ISO.test(input.dateArrivee)) return { ok: false, error: "Date d'arrivée obligatoire." };
  if (input.dateDepart && (!ISO.test(input.dateDepart) || input.dateDepart < input.dateArrivee)) return { ok: false, error: "Date de départ invalide." };
  if (!input.personneKey && !input.nomLibre.trim()) return { ok: false, error: "Choisissez une personne ou saisissez un nom." };
  const sb = await getSupabaseServerDataClient();
  if (input.id) {
    const { data: cur } = await sb.from("app_presences").select("source").eq("id", input.id).single();
    if (cur?.source === "lettre") return { ok: false, error: "Cette période vient d'une lettre d'hébergement : modifiez la lettre." };
  }
  const p = personneCols(input.type, input.personneKey, input.nomLibre);
  const row = {
    type: p.beneficiaire_type,
    joueur_id: p.joueur_id,
    entraineur_id: p.entraineur_id,
    nom_libre: p.nom_libre,
    fonction: input.fonction.trim() || null,
    date_arrivee: input.dateArrivee,
    date_depart: input.dateDepart || null,
    note: input.note.trim() || null,
    source: "manuel", // une période issue d'un billet devient « ajustée » et n'est plus recalculée
    updated_at: new Date().toISOString(),
  };
  const res = input.id ? await sb.from("app_presences").update(row).eq("id", input.id) : await sb.from("app_presences").insert(row);
  if (res.error) return { ok: false, error: res.error.message };
  revalider();
  return { ok: true, error: null };
}

export async function supprimerPresenceLogAction(id: string): Promise<LogResult> {
  const refus = await garde();
  if (refus) return refus;
  const sb = await getSupabaseServerDataClient();
  const { data: cur } = await sb.from("app_presences").select("source").eq("id", id).single();
  if (!cur) return { ok: false, error: "Période introuvable." };
  if (cur.source === "lettre") return { ok: false, error: "Période issue d'une lettre : annulez la ligne dans la lettre." };
  const del = await sb.from("app_presences").delete().eq("id", id);
  if (del.error) return { ok: false, error: del.error.message };
  revalider();
  return { ok: true, error: null };
}

/** Courriel préparé (le compte de messagerie n'est pas connecté) : marque la lettre envoyée. */
export async function marquerEnvoyeeAction(id: string, email: string): Promise<LogResult> {
  const refus = await garde();
  if (refus) return refus;
  const sb = await getSupabaseServerDataClient();
  if (email.trim()) await sb.from("app_log_lettres").update({ email_destinataire: email.trim() }).eq("id", id);
  return changerStatutLettreAction(id, "envoyee");
}
