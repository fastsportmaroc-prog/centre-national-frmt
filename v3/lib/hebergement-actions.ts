"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { v3LogError } from "./log";
import { v3RefusSi } from "./acces.server";
import type { V3HebStatutFacture } from "./hebergement-types";

export type V3HebResult = { ok: boolean; error: string | null; url?: string | null };

const BUCKET = "fosagri-factures";

/** Contrôle serveur des permissions (rubrique + action). */
async function requireAdmin(code: string, action: "voir" | "ajouter" | "modifier" | "supprimer"): Promise<V3HebResult | null> {
  const refus = await v3RefusSi(code, action);
  return refus ? { ok: false, error: refus } : null;
}

function isoOk(v: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(v);
}

export type V3HebSejourInput = {
  id?: string;
  personneKey: string; // "j:<id>" | "e:<id>" | "" (saisie libre)
  nomLibre: string;
  typeLibre: "joueur" | "staff";
  dateArrivee: string;
  dateDepart: string;
  typeChambre: "individuelle" | "double";
  partagee: boolean;
  referenceLettre: string;
  notes: string;
  factureId: string | null;
};

export async function saveSejourAction(input: V3HebSejourInput): Promise<V3HebResult> {
  const denied = await requireAdmin("hebergement", input.id ? "modifier" : "ajouter");
  if (denied) return denied;
  if (!isoOk(input.dateArrivee) || !isoOk(input.dateDepart)) {
    return { ok: false, error: "Dates invalides." };
  }
  if (input.dateDepart <= input.dateArrivee) {
    return { ok: false, error: "La date de départ doit être après la date d’arrivée." };
  }

  let joueurId: string | null = null;
  let entraineurId: string | null = null;
  let nomLibre: string | null = null;
  let type: "joueur" | "staff" = input.typeLibre;
  if (input.personneKey.startsWith("j:")) {
    joueurId = input.personneKey.slice(2);
    type = "joueur";
  } else if (input.personneKey.startsWith("e:")) {
    entraineurId = input.personneKey.slice(2);
    type = "staff";
  } else {
    nomLibre = input.nomLibre.trim();
    if (!nomLibre) return { ok: false, error: "Indique le bénéficiaire." };
  }

  const row = {
    beneficiaire_type: type,
    joueur_id: joueurId,
    entraineur_id: entraineurId,
    nom_libre: nomLibre,
    date_arrivee: input.dateArrivee,
    date_depart: input.dateDepart,
    type_chambre: input.typeChambre,
    part_chambre: input.typeChambre === "double" && input.partagee ? 0.5 : 1,
    reference_lettre: input.referenceLettre.trim() || null,
    notes: input.notes.trim() || null,
    facture_id: input.factureId || null,
    updated_at: new Date().toISOString(),
  };

  const supabase = await getSupabaseServerDataClient();
  const res = input.id
    ? await supabase.from("app_heb_sejours").update(row).eq("id", input.id)
    : await supabase.from("app_heb_sejours").insert(row);
  if (res.error) {
    v3LogError("app_heb_sejours save", res.error);
    if (res.error.code === "23505") {
      return { ok: false, error: "Ce séjour existe déjà (même bénéficiaire, mêmes dates)." };
    }
    return { ok: false, error: "Enregistrement impossible." };
  }
  revalidatePath("/v3/hebergement");
  return { ok: true, error: null };
}

export async function deleteSejourAction(id: string): Promise<V3HebResult> {
  const denied = await requireAdmin("hebergement", "supprimer");
  if (denied) return denied;
  const supabase = await getSupabaseServerDataClient();
  const res = await supabase.from("app_heb_sejours").delete().eq("id", id);
  if (res.error) {
    v3LogError("app_heb_sejours delete", res.error);
    return { ok: false, error: "Suppression impossible." };
  }
  revalidatePath("/v3/hebergement");
  return { ok: true, error: null };
}

export type V3HebFactureInput = {
  id?: string;
  numero: string;
  dateFacture: string;
  montant: number;
  statut: V3HebStatutFacture;
  notes: string;
  sejourIds: string[];
  /** Chemin du PDF déjà envoyé dans le bucket fosagri-factures (upload côté navigateur). */
  pdfPath: string | null;
  periodeDebut?: string;
  periodeFin?: string;
};

export async function saveFactureAction(input: V3HebFactureInput): Promise<V3HebResult & { id?: string }> {
  const denied = await requireAdmin("hebergement.factures", input.id ? "modifier" : "ajouter");
  if (denied) return denied;

  const numero = input.numero.trim();
  if (!numero) return { ok: false, error: "Numéro de facture obligatoire." };
  if (!Number.isFinite(input.montant) || input.montant < 0) return { ok: false, error: "Montant invalide." };
  if (!["reglee", "partielle", "a_regler", "non_renseigne"].includes(input.statut)) {
    return { ok: false, error: "Statut invalide." };
  }

  const supabase = await getSupabaseServerDataClient();
  const row: Record<string, unknown> = {
    numero,
    date_facture: isoOk(input.dateFacture) ? input.dateFacture : null,
    montant: input.montant,
    statut: input.statut,
    notes: input.notes.trim() || null,
    periode_debut: input.periodeDebut && isoOk(input.periodeDebut) ? input.periodeDebut : null,
    periode_fin: input.periodeFin && isoOk(input.periodeFin) ? input.periodeFin : null,
    updated_at: new Date().toISOString(),
  };
  if (!input.id) row.montant_regle = input.statut === "reglee" ? input.montant : 0;
  if (input.pdfPath) row.pdf_path = input.pdfPath;

  const res = input.id
    ? await supabase.from("app_heb_factures").update(row).eq("id", input.id).select("id").single()
    : await supabase.from("app_heb_factures").insert(row).select("id").single();
  if (res.error || !res.data) {
    v3LogError("app_heb_factures save", res.error);
    if (res.error?.code === "23505") return { ok: false, error: "Ce numéro de facture existe déjà." };
    return { ok: false, error: "Enregistrement de la facture impossible." };
  }
  const factureId = (res.data as { id: string }).id;

  if (input.sejourIds.length) {
    const link = await supabase.from("app_heb_sejours").update({ facture_id: factureId }).in("id", input.sejourIds);
    if (link.error) v3LogError("app_heb_sejours link", link.error);
  }

  revalidatePath("/v3/hebergement");
  return { ok: true, error: null, id: factureId };
}

export async function factureStatutAction(id: string, statut: V3HebStatutFacture): Promise<V3HebResult> {
  const denied = await requireAdmin("hebergement.factures", "modifier");
  if (denied) return denied;
  const supabase = await getSupabaseServerDataClient();
  const res = await supabase
    .from("app_heb_factures")
    .update({ statut, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (res.error) {
    v3LogError("app_heb_factures statut", res.error);
    return { ok: false, error: "Mise à jour impossible." };
  }
  revalidatePath("/v3/hebergement");
  return { ok: true, error: null };
}

export type V3HebReglementInput = {
  id: string;
  montantRegle: number;
  dateReglement: string;
  justificatifPath: string | null;
};

/** Règlement d'une facture FOS Agri (gestion interne FRMT). Le statut est déduit du montant réglé. */
export async function reglementFactureAction(input: V3HebReglementInput): Promise<V3HebResult> {
  const denied = await requireAdmin("hebergement.factures", "modifier");
  if (denied) return denied;
  if (!Number.isFinite(input.montantRegle) || input.montantRegle < 0) return { ok: false, error: "Montant réglé invalide." };
  const supabase = await getSupabaseServerDataClient();
  const cur = await supabase.from("app_heb_factures").select("montant").eq("id", input.id).maybeSingle();
  if (cur.error || !cur.data) return { ok: false, error: "Facture introuvable." };
  const montant = Number((cur.data as { montant: number | string }).montant ?? 0);
  const statut: V3HebStatutFacture =
    input.montantRegle <= 0 ? "a_regler" : input.montantRegle + 0.009 >= montant ? "reglee" : "partielle";
  const row: Record<string, unknown> = {
    montant_regle: input.montantRegle,
    date_reglement: isoOk(input.dateReglement) ? input.dateReglement : null,
    statut,
    updated_at: new Date().toISOString(),
  };
  if (input.justificatifPath) row.justificatif_path = input.justificatifPath;
  const res = await supabase.from("app_heb_factures").update(row).eq("id", input.id);
  if (res.error) {
    v3LogError("app_heb_factures reglement", res.error);
    return { ok: false, error: "Enregistrement du règlement impossible." };
  }
  revalidatePath("/v3/hebergement");
  return { ok: true, error: null };
}

/** URL signée (10 min) du justificatif de paiement — gestion interne (admin). */
export async function justificatifUrlAction(id: string): Promise<V3HebResult> {
  const denied = await requireAdmin("hebergement.factures", "voir");
  if (denied) return denied;
  const supabase = await getSupabaseServerDataClient();
  const res = await supabase.from("app_heb_factures").select("justificatif_path").eq("id", id).maybeSingle();
  const path = (res.data as { justificatif_path: string | null } | null)?.justificatif_path;
  if (res.error || !path) return { ok: false, error: "Aucun justificatif pour cette facture." };
  const storageClient = createSupabaseAdminClient() ?? supabase;
  const signed = await storageClient.storage.from(BUCKET).createSignedUrl(path, 600);
  if (signed.error || !signed.data) return { ok: false, error: "Justificatif introuvable." };
  return { ok: true, error: null, url: signed.data.signedUrl };
}

/** URL signée (10 min) pour consulter le PDF de la facture — gestion interne (admin). */
export async function facturePdfUrlAction(id: string): Promise<V3HebResult> {
  const denied = await requireAdmin("hebergement.factures", "voir");
  if (denied) return denied;
  const supabase = await getSupabaseServerDataClient();
  const res = await supabase.from("app_heb_factures").select("pdf_path").eq("id", id).maybeSingle();
  const path = (res.data as { pdf_path: string | null } | null)?.pdf_path;
  if (res.error || !path) return { ok: false, error: "Aucun PDF pour cette facture." };
  const admin = createSupabaseAdminClient();
  const storageClient = admin ?? supabase;
  const signed = await storageClient.storage.from(BUCKET).createSignedUrl(path, 600);
  if (signed.error || !signed.data) {
    v3LogError("fosagri signed url", signed.error);
    return { ok: false, error: "PDF introuvable." };
  }
  return { ok: true, error: null, url: signed.data.signedUrl };
}
