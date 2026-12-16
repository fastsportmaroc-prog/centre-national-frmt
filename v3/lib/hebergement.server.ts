import "server-only";
import { v3NomComplet, v3NomLibre } from "./format";

import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { loadCatalogueCoachs, loadCatalogueJoueurs } from "./catalogue.server";
import { v3LogError } from "./log";
import type {
  V3HebFacture,
  V3HebLoad,
  V3HebPersonneOption,
  V3HebSejour,
  V3HebStatutFacture,
} from "./hebergement-types";

type PersonneJoin = { prenom: string | null; nom: string | null; photo_url: string | null } | null;

type SejourRow = {
  id: string;
  beneficiaire_type: "joueur" | "staff";
  joueur_id: string | null;
  entraineur_id: string | null;
  nom_libre: string | null;
  date_arrivee: string;
  date_depart: string;
  type_chambre: "individuelle" | "double";
  nb_nuitees: number | null;
  montant: number | string | null;
  facture_id: string | null;
  reference_lettre: string | null;
  notes: string | null;
  joueurs: PersonneJoin;
  entraineurs: PersonneJoin;
  app_heb_factures: { numero: string | null } | null;
};

type FactureRow = {
  id: string;
  numero: string;
  date_facture: string | null;
  montant: number | string | null;
  statut: V3HebStatutFacture;
  pdf_path: string | null;
  notes: string | null;
  periode_debut: string | null;
  periode_fin: string | null;
  montant_regle: number | string | null;
  date_reglement: string | null;
  justificatif_path: string | null;
};

function nomPersonne(p: PersonneJoin): string | null {
  if (!p) return null;
  const n = v3NomComplet(p.prenom ?? "", p.nom ?? "");
  return n && n !== "—" ? n : null;
}

function isMissingTable(message: string | undefined): boolean {
  const m = (message ?? "").toLowerCase();
  return m.includes("does not exist") || m.includes("schema cache") || m.includes("could not find");
}

export async function loadHebergement(): Promise<V3HebLoad> {
  const empty: V3HebLoad = { ready: false, error: null, sejours: [], factures: [], personnes: [] };
  if (!isSupabaseConfigured()) return { ...empty, error: "Supabase non configuré." };

  const supabase = await getSupabaseServerDataClient();
  const [sejRes, facRes, joueurs, coachs] = await Promise.all([
    supabase
      .from("app_heb_sejours")
      .select(
        "id, beneficiaire_type, joueur_id, entraineur_id, nom_libre, date_arrivee, date_depart, type_chambre, nb_nuitees, montant, facture_id, reference_lettre, notes, joueurs(prenom, nom, photo_url), entraineurs(prenom, nom, photo_url), app_heb_factures(numero)",
      )
      .order("date_arrivee", { ascending: false }),
    supabase
      .from("app_heb_factures")
      .select("id, numero, date_facture, montant, statut, pdf_path, notes, periode_debut, periode_fin, montant_regle, date_reglement, justificatif_path")
      .order("date_facture", { ascending: false, nullsFirst: false }),
    loadCatalogueJoueurs(),
    loadCatalogueCoachs(),
  ]);

  if (sejRes.error || facRes.error) {
    const err = sejRes.error ?? facRes.error;
    v3LogError("app_heb load", err);
    if (isMissingTable(err?.message)) return { ...empty, error: null };
    return { ...empty, error: "Impossible de charger l’hébergement." };
  }

  const sejours: V3HebSejour[] = ((sejRes.data ?? []) as unknown as SejourRow[]).map((r) => {
    const personne = r.joueurs ?? r.entraineurs;
    const nom = nomPersonne(personne) ?? (v3NomLibre(r.nom_libre) || "Sans nom");
    const key = r.joueur_id
      ? `j:${r.joueur_id}`
      : r.entraineur_id
        ? `e:${r.entraineur_id}`
        : `l:${(r.nom_libre ?? "").trim().toLowerCase()}`;
    return {
      id: r.id,
      beneficiaireType: r.beneficiaire_type,
      personneKey: key,
      nom,
      photoUrl: personne?.photo_url ?? null,
      dateArrivee: r.date_arrivee,
      dateDepart: r.date_depart,
      typeChambre: r.type_chambre,
      nbNuitees: Number(r.nb_nuitees ?? 0),
      montant: Number(r.montant ?? 0),
      factureId: r.facture_id,
      factureNumero: r.app_heb_factures?.numero ?? null,
      referenceLettre: r.reference_lettre,
      notes: r.notes,
    };
  });

  const factures: V3HebFacture[] = ((facRes.data ?? []) as unknown as FactureRow[]).map((f) => ({
    id: f.id,
    numero: f.numero,
    dateFacture: f.date_facture,
    montant: Number(f.montant ?? 0),
    statut: f.statut,
    hasPdf: Boolean(f.pdf_path),
    notes: f.notes,
    periodeDebut: f.periode_debut,
    periodeFin: f.periode_fin,
    montantRegle: Number(f.montant_regle ?? 0),
    dateReglement: f.date_reglement,
    hasJustificatif: Boolean(f.justificatif_path),
  }));

  const personnes: V3HebPersonneOption[] = [
    ...joueurs.map((p) => ({ key: `j:${p.id}`, type: "joueur" as const, id: p.id, nom: v3NomComplet(p.prenom, p.nom) })),
    ...coachs.map((p) => ({ key: `e:${p.id}`, type: "staff" as const, id: p.id, nom: v3NomComplet(p.prenom, p.nom) })),
  ];

  return { ready: true, error: null, sejours, factures, personnes };
}
