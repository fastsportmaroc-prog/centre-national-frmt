import "server-only";

import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { v3GetAcces } from "./acces.server";
import { v3NomComplet, v3NomFamille, v3NomLibre, v3Prenom } from "./format";
import { gmailConfigure } from "./logistique-gmail.server";
import { v3LogError } from "./log";
import type {
  LogBillet,
  LogEtablissement,
  LogJournal,
  LogLettre,
  LogLigne,
  LogLoad,
  LogPersonne,
  LogPresence,
} from "./logistique-types";

type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? null : String(v));
const n = (v: unknown, d = 0) => (v == null || v === "" ? d : Number(v));

export function logToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Casablanca" });
}

/** Seul le propriétaire (s.abderrazzaq) accède à la Logistique. */
export async function logEstProprietaire(): Promise<boolean> {
  const acces = await v3GetAcces();
  return acces.proprietaire;
}

function personne(r: Row, nomLibre: unknown): { nom: string; prenom: string; nomFamille: string; photoUrl: string | null; key: string } {
  const j = r.joueurs as Row | null;
  const e = r.entraineurs as Row | null;
  const p = j ?? e;
  if (p) {
    return {
      nom: v3NomComplet(String(p.prenom ?? ""), String(p.nom ?? "")),
      prenom: v3Prenom(String(p.prenom ?? "")),
      nomFamille: v3NomFamille(String(p.nom ?? "")),
      photoUrl: s(p.photo_url),
      key: r.joueur_id ? `j:${r.joueur_id}` : `e:${r.entraineur_id}`,
    };
  }
  const libre = v3NomLibre(String(nomLibre ?? "")) || "Sans nom";
  const [prenom, ...reste] = libre.split(" ");
  return { nom: libre, prenom: prenom ?? "", nomFamille: reste.join(" "), photoUrl: null, key: `l:${libre.toLowerCase()}` };
}

export async function loadLogistique(): Promise<LogLoad> {
  const today = logToday();
  const vide: LogLoad = {
    ready: false,
    error: null,
    today,
    etablissements: [],
    lettres: [],
    billets: [],
    presences: [],
    personnes: [],
    journal: [],
    messagerie: { connectee: false, fournisseur: null, adresse: null, filtre: null, note: null, oauthPret: gmailConfigure() },
    signature: { nom: "HAMALI Ayoub", titre: "Le Directeur Général de la FRMT" },
  };
  if (!isSupabaseConfigured()) return { ...vide, error: "Supabase non configuré." };
  if (!(await logEstProprietaire())) return { ...vide, error: "Accès réservé." };

  try {
    const sb = await getSupabaseServerDataClient();
    const depuis = logAjouterJoursIso(today, -400);
    const [etabR, lettresR, lignesR, billetsR, presR, joueursR, coachsR, journalR, paramsR] = await Promise.all([
      sb.from("app_log_etablissements").select("*").order("nom"),
      sb.from("app_log_lettres").select("*").order("date_lettre", { ascending: false }),
      sb
        .from("app_log_lettre_lignes")
        .select("*, joueurs(prenom, nom, photo_url), entraineurs(prenom, nom, photo_url)")
        .order("ordre"),
      sb
        .from("app_log_billets")
        .select("*, joueurs(prenom, nom, photo_url), entraineurs(prenom, nom, photo_url)")
        .order("date_vol", { ascending: false }),
      sb
        .from("app_presences")
        .select("id, type, joueur_id, entraineur_id, nom_libre, fonction, date_arrivee, date_depart, note, source, lettre_ligne_id, billet_id, joueurs(prenom, nom, photo_url), entraineurs(prenom, nom, photo_url, specialite)")
        .or(`date_depart.is.null,date_depart.gte.${depuis}`)
        .order("date_arrivee"),
      sb.from("joueurs").select("id, prenom, nom, photo_url, categorie_age").order("prenom"),
      sb.from("entraineurs").select("id, prenom, nom, photo_url, specialite").order("prenom"),
      sb.from("app_log_journal").select("id, lettre_id, action, detail, created_at").order("created_at", { ascending: false }).limit(150),
      sb.from("app_log_parametres").select("cle, valeur"),
    ]);
    const err = [etabR, lettresR, lignesR, billetsR, presR, joueursR, coachsR, journalR, paramsR].find((r) => r.error)?.error;
    if (err) {
      v3LogError("loadLogistique", err.message);
      if (/app_log_/.test(err.message)) return { ...vide, error: "Tables Logistique absentes (migration 079)." };
      return { ...vide, error: err.message };
    }

    // facturation des séjours liés (lecture séparée : deux liens existent entre lignes et séjours)
    const sejourIds = ((lignesR.data ?? []) as Row[]).map((r) => r.sejour_id).filter(Boolean) as string[];
    const factureParSejour = new Map<string, string | null>();
    for (let i = 0; i < sejourIds.length; i += 300) {
      const { data } = await sb.from("app_heb_sejours").select("id, facture_id").in("id", sejourIds.slice(i, i + 300));
      for (const r of (data ?? []) as Row[]) factureParSejour.set(String(r.id), s(r.facture_id));
    }

    const etablissements: LogEtablissement[] = ((etabR.data ?? []) as Row[]).map((r) => ({
      id: String(r.id),
      nom: String(r.nom ?? ""),
      ville: s(r.ville),
      adresse: s(r.adresse),
      destinataire: s(r.destinataire),
      email: s(r.email),
      telephone: s(r.telephone),
      contact: s(r.contact),
      tarifDefaut: n(r.tarif_defaut, 500),
      actif: Boolean(r.actif),
    }));

    const lignesParLettre = new Map<string, LogLigne[]>();
    for (const r of (lignesR.data ?? []) as Row[]) {
      const p = personne(r, r.nom_libre);
      const l: LogLigne = {
        id: String(r.id),
        ordre: n(r.ordre),
        beneficiaireType: r.beneficiaire_type === "joueur" ? "joueur" : "staff",
        personneKey: p.key,
        joueurId: s(r.joueur_id),
        entraineurId: s(r.entraineur_id),
        nomLibre: s(r.nom_libre),
        nom: p.nom,
        prenom: p.prenom,
        nomFamille: p.nomFamille,
        photoUrl: p.photoUrl,
        qualite: s(r.qualite),
        dateArrivee: String(r.date_arrivee),
        dateDepart: String(r.date_depart),
        typeChambre: r.type_chambre === "double" ? "double" : "individuelle",
        prixNuit: n(r.prix_nuit, 500),
        observations: s(r.observations),
        statut: r.statut === "annulee" ? "annulee" : "active",
        sejourId: s(r.sejour_id),
        sejourImporte: Boolean(r.sejour_importe),
        factureId: r.sejour_id ? factureParSejour.get(String(r.sejour_id)) ?? null : null,
      };
      const k = String(r.lettre_id);
      lignesParLettre.set(k, [...(lignesParLettre.get(k) ?? []), l]);
    }

    const lettres: LogLettre[] = ((lettresR.data ?? []) as Row[]).map((r) => ({
      id: String(r.id),
      reference: String(r.reference),
      etablissementId: s(r.etablissement_id),
      dateLettre: String(r.date_lettre),
      objet: s(r.objet),
      statut: (r.statut as LogLettre["statut"]) ?? "brouillon",
      afficherTarifs: Boolean(r.afficher_tarifs),
      observations: s(r.observations),
      notesInternes: s(r.notes_internes),
      emailDestinataire: s(r.email_destinataire),
      envoyeeLe: s(r.envoyee_le),
      valideeLe: s(r.validee_le),
      importee: Boolean(r.importee),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      lignes: (lignesParLettre.get(String(r.id)) ?? []).sort((a, b) => a.ordre - b.ordre),
    }));
    const refParLettre = new Map(lettres.map((l) => [l.id, l.reference]));

    const billets: LogBillet[] = ((billetsR.data ?? []) as Row[]).map((r) => {
      const rattache = Boolean(r.joueur_id || r.entraineur_id || r.nom_libre);
      const p = rattache ? personne(r, r.nom_libre) : null;
      return {
        id: String(r.id),
        beneficiaireType: r.beneficiaire_type === "joueur" ? "joueur" : "staff",
        personneKey: p?.key ?? null,
        joueurId: s(r.joueur_id),
        entraineurId: s(r.entraineur_id),
        nomLibre: s(r.nom_libre),
        nom: p?.nom ?? (v3NomLibre(String(r.nom_passager ?? "")) || "Passager à identifier"),
        nomPassager: s(r.nom_passager),
        sens: (r.sens as LogBillet["sens"]) ?? "aller",
        dateVol: s(r.date_vol),
        heureDepart: r.heure_depart ? String(r.heure_depart).slice(0, 5) : null,
        heureArrivee: r.heure_arrivee ? String(r.heure_arrivee).slice(0, 5) : null,
        numeroVol: s(r.numero_vol),
        compagnie: s(r.compagnie),
        origine: s(r.origine),
        destination: s(r.destination),
        pnr: s(r.pnr),
        source: (r.source as LogBillet["source"]) ?? "manuel",
        emailSujet: s(r.email_sujet),
        statut: (r.statut as LogBillet["statut"]) ?? "a_valider",
        utiliserPourPresence: Boolean(r.utiliser_pour_presence),
        notes: s(r.notes),
        prixTtc: r.prix_ttc == null ? null : n(r.prix_ttc),
        prixParPersonne: Boolean(r.prix_par_personne),
        devise: s(r.devise),
        numeroBillet: s(r.numero_billet),
        billetEmis: Boolean(r.billet_emis),
        paiementStatut: r.paiement_statut === "paye" || r.paiement_statut === "partiel" ? r.paiement_statut : "a_payer",
        payeLe: s(r.paye_le),
        montantPaye: r.montant_paye == null ? null : n(r.montant_paye),
      };
    });

    const presences: LogPresence[] = ((presR.data ?? []) as Row[]).map((r) => {
      const p = personne(r, r.nom_libre);
      const e = r.entraineurs as Row | null;
      return {
        id: String(r.id),
        type: r.type === "joueur" ? "joueur" : "staff",
        personneKey: p.key,
        nom: p.nom,
        photoUrl: p.photoUrl,
        fonction: s(r.fonction) ?? s(e?.specialite),
        dateArrivee: String(r.date_arrivee),
        dateDepart: s(r.date_depart),
        note: s(r.note),
        source: String(r.source ?? "manuel"),
        lettreLigneId: s(r.lettre_ligne_id),
        billetId: s(r.billet_id),
      };
    });

    const personnes: LogPersonne[] = [
      ...((joueursR.data ?? []) as Row[]).map((r) => ({
        key: `j:${r.id}`,
        type: "joueur" as const,
        id: String(r.id),
        nom: v3NomComplet(String(r.prenom ?? ""), String(r.nom ?? "")),
        prenom: v3Prenom(String(r.prenom ?? "")),
        nomFamille: v3NomFamille(String(r.nom ?? "")),
        fonction: null,
        categorie: s(r.categorie_age),
        photoUrl: s(r.photo_url),
      })),
      ...((coachsR.data ?? []) as Row[]).map((r) => ({
        key: `e:${r.id}`,
        type: "staff" as const,
        id: String(r.id),
        nom: v3NomComplet(String(r.prenom ?? ""), String(r.nom ?? "")),
        prenom: v3Prenom(String(r.prenom ?? "")),
        nomFamille: v3NomFamille(String(r.nom ?? "")),
        fonction: s(r.specialite),
        categorie: null,
        photoUrl: s(r.photo_url),
      })),
    ].filter((p) => p.nom && p.nom !== "—");

    const journal: LogJournal[] = ((journalR.data ?? []) as Row[]).map((r) => ({
      id: n(r.id),
      lettreId: s(r.lettre_id),
      reference: r.lettre_id ? refParLettre.get(String(r.lettre_id)) ?? null : null,
      action: String(r.action),
      detail: r.detail,
      createdAt: String(r.created_at),
    }));

    const params = new Map(((paramsR.data ?? []) as Row[]).map((r) => [String(r.cle), (r.valeur ?? {}) as Row]));
    const mail = params.get("messagerie") ?? {};
    const sig = params.get("signature") ?? {};

    return {
      ready: true,
      error: null,
      today,
      etablissements,
      lettres,
      billets,
      presences,
      personnes,
      journal,
      messagerie: {
        connectee: Boolean(mail.connectee),
        fournisseur: s(mail.fournisseur),
        adresse: s(mail.adresse),
        filtre: s(mail.filtre),
        note: s(mail.note),
        oauthPret: gmailConfigure(),
      },
      signature: { nom: String(sig.nom ?? "HAMALI Ayoub"), titre: String(sig.titre ?? "Le Directeur Général de la FRMT") },
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    v3LogError("loadLogistique", msg);
    return { ...vide, error: msg };
  }
}

function logAjouterJoursIso(iso: string, j: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + j);
  return d.toISOString().slice(0, 10);
}
