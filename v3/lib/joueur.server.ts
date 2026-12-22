import "server-only";

import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { v3GetAcces } from "./acces.server";
import { v3NomComplet, v3TodayISO, v3ShiftWeek } from "./format";
import { v3LogError } from "./log";
import { loadSemaineProgramme } from "./programme.server";
import type { V3SeanceView } from "./programme-types";
import type {
  AccesHebergement,
  Demande,
  DemandeMessage,
  DemandeStatut,
  DemandeType,
  NotifJoueur,
  ProfilJoueur,
  SejourJoueur,
} from "./joueur-types";
import { JR_BASE, demandeEnTraitement } from "./joueur-types";

type Row = Record<string, unknown>;
const s = (v: unknown): string | null => (v == null || v === "" ? null : String(v));

export type JrContexte = {
  ready: boolean;
  error: string | null;
  today: string;
  userId: string | null;
  email: string | null;
  /** Fiche joueur liée au compte (par e-mail, côté base). Null = compte sans fiche liée. */
  joueurId: string | null;
  proprietaire: boolean;
};

/** Identité du joueur : toujours déterminée par la base (app_my_joueur_id), jamais par le navigateur. */
export async function jrContexte(): Promise<JrContexte> {
  const today = v3TodayISO();
  const vide: JrContexte = { ready: false, error: null, today, userId: null, email: null, joueurId: null, proprietaire: false };
  if (!isSupabaseConfigured()) return { ...vide, error: "Supabase non configuré." };
  const acces = await v3GetAcces();
  if (!acces.userId) return { ...vide, error: "Non connecté." };
  try {
    const sb = await getSupabaseServerDataClient();
    const { data } = await sb.rpc("app_my_joueur_id");
    return { ready: true, error: null, today, userId: acces.userId, email: acces.email, joueurId: (data as string | null) ?? null, proprietaire: acces.proprietaire };
  } catch (e) {
    return { ...vide, userId: acces.userId, error: e instanceof Error ? e.message : String(e) };
  }
}

function calculerAge(iso: string | null): number | null {
  if (!iso) return null;
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  const n = new Date();
  let age = n.getUTCFullYear() - d.getUTCFullYear();
  if (n.getUTCMonth() < d.getUTCMonth() || (n.getUTCMonth() === d.getUTCMonth() && n.getUTCDate() < d.getUTCDate())) age -= 1;
  return age;
}

/** Fiche du joueur : lue avec l'identité vérifiée par la base, jamais avec un identifiant venu du navigateur. */
export async function jrProfil(joueurId: string): Promise<ProfilJoueur | null> {
  const admin = createSupabaseAdminClient();
  const sb = admin ?? (await getSupabaseServerDataClient());
  const { data } = await sb
    .from("joueurs")
    .select("id, prenom, nom, photo_url, categorie_age, club, ipin, date_naissance, telephone, email, passeport_numero")
    .eq("id", joueurId)
    .maybeSingle();
  if (!data) return null;
  const age = calculerAge(s(data.date_naissance));
  return {
    id: String(data.id),
    prenom: String(data.prenom ?? ""),
    nom: String(data.nom ?? ""),
    photoUrl: s(data.photo_url),
    categorie: s(data.categorie_age),
    club: s(data.club),
    licence: s(data.ipin),
    dateNaissance: s(data.date_naissance),
    telephone: s(data.telephone),
    email: s(data.email),
    adresse: null,
    passeport: s(data.passeport_numero),
    mineur: age !== null && age < 18,
  };
}

function messagesDe(rows: Row[]): DemandeMessage[] {
  return rows.map((m) => ({ id: String(m.id), auteur: m.auteur === "logistique" ? "logistique" : "joueur", texte: String(m.texte ?? ""), createdAt: String(m.created_at) }));
}

export async function jrDemandes(joueurId: string | null, nomsParId?: Map<string, { nom: string; categorie: string | null }>): Promise<Demande[]> {
  const sb = await getSupabaseServerDataClient();
  let q = sb.from("app_jr_demandes").select("*").order("created_at", { ascending: false }).limit(500);
  if (joueurId) q = q.eq("joueur_id", joueurId);
  const { data, error } = await q;
  if (error) {
    v3LogError("app_jr_demandes", error.message);
    return [];
  }
  const rows = (data ?? []) as Row[];
  if (!rows.length) return [];
  const ids = rows.map((r) => String(r.id));
  const [msgR, histR] = await Promise.all([
    sb.from("app_jr_demande_messages").select("id, demande_id, auteur, texte, created_at").in("demande_id", ids).order("created_at"),
    sb.from("app_jr_demande_historique").select("id, demande_id, ancien_statut, nouveau_statut, par_email, detail, at").in("demande_id", ids).order("at"),
  ]);
  const msgs = new Map<string, Row[]>();
  for (const m of (msgR.data ?? []) as Row[]) msgs.set(String(m.demande_id), [...(msgs.get(String(m.demande_id)) ?? []), m]);
  const hist = new Map<string, Row[]>();
  for (const h of (histR.data ?? []) as Row[]) hist.set(String(h.demande_id), [...(hist.get(String(h.demande_id)) ?? []), h]);

  return rows.map((r) => {
    const id = String(r.id);
    const jid = String(r.joueur_id);
    const nom = nomsParId?.get(jid);
    return {
      id,
      joueurId: jid,
      joueurNom: nom?.nom ?? "",
      joueurCategorie: nom?.categorie ?? null,
      type: r.type as DemandeType,
      statut: r.statut as DemandeStatut,
      dateArrivee: s(r.date_arrivee),
      dateDepart: s(r.date_depart),
      nuitees: r.nuitees == null ? null : Number(r.nuitees),
      motif: s(r.motif),
      observations: s(r.observations),
      details: (r.details as Record<string, unknown> | null) ?? {},
      sejourId: s(r.sejour_id),
      lettreLigneId: s(r.lettre_ligne_id),
      commentaire: s(r.commentaire_logistique),
      traiteLe: s(r.traite_le),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      messages: messagesDe(msgs.get(id) ?? []),
      historique: (hist.get(id) ?? []).map((h) => ({ id: Number(h.id), ancien: s(h.ancien_statut), nouveau: s(h.nouveau_statut), par: s(h.par_email), detail: s(h.detail), at: String(h.at) })),
    };
  });
}

export async function jrAcces(joueurId: string): Promise<AccesHebergement[]> {
  const sb = await getSupabaseServerDataClient();
  // La base ne renvoie plus le code une fois le séjour terminé (policy sur date_depart).
  const { data, error } = await sb.from("app_jr_acces_heb").select("*").eq("joueur_id", joueurId).order("date_arrivee");
  if (error) {
    v3LogError("app_jr_acces_heb", error.message);
    return [];
  }
  return ((data ?? []) as Row[]).map((r) => ({
    id: String(r.id),
    demandeId: s(r.demande_id),
    sejourId: s(r.sejour_id),
    etablissement: s(r.etablissement),
    chambre: s(r.chambre),
    code: s(r.code_acces),
    consignes: s(r.consignes),
    dateArrivee: String(r.date_arrivee),
    dateDepart: String(r.date_depart),
    nuitees: Math.max(0, Math.round((new Date(`${r.date_depart}T12:00:00Z`).getTime() - new Date(`${r.date_arrivee}T12:00:00Z`).getTime()) / 86400000)),
    version: Number(r.version ?? 1),
    updatedAt: String(r.updated_at),
  }));
}

export async function jrSejours(): Promise<SejourJoueur[]> {
  const sb = await getSupabaseServerDataClient();
  const { data, error } = await sb.rpc("app_jr_mes_sejours");
  if (error) {
    v3LogError("app_jr_mes_sejours", error.message);
    return [];
  }
  return ((data ?? []) as Row[]).map((r) => ({
    sejourId: String(r.sejour_id),
    dateArrivee: String(r.date_arrivee),
    dateDepart: String(r.date_depart),
    nuitees: Number(r.nuitees ?? 0),
    typeChambre: String(r.type_chambre ?? "individuelle"),
    reference: s(r.reference_lettre),
  }));
}

export type DeplacementJoueur = { id: string; tournoi: string; ville: string | null; pays: string | null; depart: string; retour: string; debut: string; fin: string };
export async function jrDeplacements(): Promise<DeplacementJoueur[]> {
  const sb = await getSupabaseServerDataClient();
  const { data, error } = await sb.rpc("app_jr_mes_deplacements");
  if (error) return [];
  return ((data ?? []) as Row[]).map((r) => ({
    id: String(r.id), tournoi: String(r.tournoi ?? ""), ville: s(r.ville), pays: s(r.pays_nom),
    depart: String(r.date_depart), retour: String(r.date_retour_prevue), debut: String(r.date_debut), fin: String(r.date_fin),
  }));
}

/** Notifications du joueur : nouvelles (demandes, hébergement…) + programme existant, dans un seul centre. */
export async function jrNotifications(userId: string, limite = 80): Promise<NotifJoueur[]> {
  const sb = await getSupabaseServerDataClient();
  const [jr, prog] = await Promise.all([
    sb.from("app_jr_notifications").select("id, type, titre, corps, lien, lu, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(limite),
    sb.from("app_notifications").select("id, type, titre, corps, lu, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(limite),
  ]);
  const a: NotifJoueur[] = ((jr.data ?? []) as Row[]).map((r) => ({
    id: String(r.id), source: "jr", type: String(r.type), titre: String(r.titre), corps: s(r.corps), lien: s(r.lien) ?? `${JR_BASE}`, lu: Boolean(r.lu), createdAt: String(r.created_at),
  }));
  const b: NotifJoueur[] = ((prog.data ?? []) as Row[]).map((r) => ({
    id: String(r.id), source: "programme", type: String(r.type), titre: String(r.titre), corps: s(r.corps), lien: `${JR_BASE}/programme`, lu: Boolean(r.lu), createdAt: String(r.created_at),
  }));
  return [...a, ...b].sort((x, y) => y.createdAt.localeCompare(x.createdAt)).slice(0, limite);
}

export async function jrNonLues(userId: string): Promise<number> {
  const sb = await getSupabaseServerDataClient();
  const [a, b] = await Promise.all([
    sb.from("app_jr_notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("lu", false),
    sb.from("app_notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("lu", false),
  ]);
  return (a.count ?? 0) + (b.count ?? 0);
}

export type JrAccueil = {
  profil: ProfilJoueur | null;
  seancesJour: V3SeanceView[];
  prochaineSeance: V3SeanceView | null;
  sejourActuel: SejourJoueur | null;
  accesActuel: AccesHebergement | null;
  reservationEnCours: Demande | null;
  deplacement: DeplacementJoueur | null;
  nbDemandesEnCours: number;
  demandesAction: number;
  nonLues: number;
};

export async function loadJrAccueil(ctx: JrContexte): Promise<JrAccueil> {
  const vide: JrAccueil = { profil: null, seancesJour: [], prochaineSeance: null, sejourActuel: null, accesActuel: null, reservationEnCours: null, deplacement: null, nbDemandesEnCours: 0, demandesAction: 0, nonLues: 0 };
  if (!ctx.joueurId || !ctx.userId) return vide;
  const today = ctx.today;
  const [profil, semaine1, semaine2, sejours, acces, demandes, deps, nonLues] = await Promise.all([
    jrProfil(ctx.joueurId),
    loadSemaineProgramme({ date: today, joueurId: ctx.joueurId, staff: false }),
    loadSemaineProgramme({ date: v3ShiftWeek(today, 1), joueurId: ctx.joueurId, staff: false }),
    jrSejours(),
    jrAcces(ctx.joueurId),
    jrDemandes(ctx.joueurId),
    jrDeplacements(),
    jrNonLues(ctx.userId),
  ]);
  const heureCourante = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Casablanca" });
  const actives = (l: V3SeanceView[]) => l.filter((x) => !x.annulee);
  const toutes = [...actives(semaine1.seances), ...actives(semaine2.seances)].sort((a, b) => (a.dateSeance + a.heureDebut).localeCompare(b.dateSeance + b.heureDebut));
  const prochaine = toutes.find((x) => x.dateSeance > today || (x.dateSeance === today && x.heureDebut.slice(0, 5) >= heureCourante)) ?? null;
  const futurs = sejours.filter((x) => x.dateDepart >= today).sort((a, b) => a.dateArrivee.localeCompare(b.dateArrivee));
  const sejour = futurs[0] ?? null;
  const accesSejour = sejour ? acces.find((a) => a.sejourId === sejour.sejourId || (a.dateArrivee === sejour.dateArrivee && a.dateDepart === sejour.dateDepart)) ?? null : acces.find((a) => a.dateDepart >= today) ?? null;
  return {
    profil,
    seancesJour: actives(semaine1.seances).filter((x) => x.dateSeance === today),
    prochaineSeance: prochaine,
    sejourActuel: sejour,
    accesActuel: accesSejour,
    reservationEnCours: demandes.find((d) => d.type === "hebergement" && d.statut !== "annulee" && d.statut !== "refusee" && (d.dateDepart ?? "") >= today && (d.statut !== "confirmee" || !sejour)) ?? null,
    deplacement: deps.find((d) => d.retour >= today) ?? null,
    nbDemandesEnCours: demandes.filter((d) => demandeEnTraitement(d.statut) || d.statut === "validee").length,
    demandesAction: demandes.filter((d) => d.statut === "info_requise").length,
    nonLues,
  };
}

export { v3NomComplet };
