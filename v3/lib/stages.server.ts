import "server-only";
import { v3NomComplet, v3NomLibre } from "./format";

import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { v3LogError } from "./log";
import type {
  V3PartStatut,
  V3Stage,
  V3StageJoueur,
  V3StageSexe,
  V3StagesLoad,
  V3StageStatut,
  V3StageType,
  V3StaffRole,
} from "./stages-types";

const nom = (p: { prenom?: unknown; nom?: unknown } | null | undefined) =>
  p ? v3NomComplet(String(p.prenom ?? ""), String(p.nom ?? "")) : "";

/** Lecture admin (RLS app_is_admin). Les agrégats viennent des modules existants. */
export async function loadStages(): Promise<V3StagesLoad> {
  const empty: V3StagesLoad = { ready: false, error: null, stages: [], joueurs: [], coachs: [] };
  if (!isSupabaseConfigured()) return { ...empty, error: "Supabase non configuré." };
  const db = await getSupabaseServerDataClient();

  const [st, parts, staff, seances, sejours, joueurs, coachs] = await Promise.all([
    db.from("app_stages").select("*").order("date_debut", { ascending: false }),
    db.from("app_stage_participants").select("stage_id, joueur_id, statut_participation, observations"),
    db.from("app_stage_staff").select("stage_id, entraineur_id, nom_libre, role, entraineurs(prenom, nom)"),
    db.from("app_seances").select("stage_id, date_seance, heure_debut, duree_minutes, terrain_id, coach_id, coach2_id, annulee").not("stage_id", "is", null),
    db.from("app_heb_sejours").select("stage_id, nb_nuitees, montant, part_chambre, joueur_id, entraineur_id, nom_libre").not("stage_id", "is", null),
    db.from("joueurs").select("id, prenom, nom, club, categorie_age, sexe, date_naissance, statut"),
    db.from("entraineurs").select("id, prenom, nom"),
  ]);
  const err = st.error ?? parts.error ?? staff.error ?? seances.error ?? sejours.error ?? joueurs.error ?? coachs.error;
  if (err) {
    v3LogError("loadStages", err);
    return { ...empty, error: err.message };
  }

  const coachNom = new Map((coachs.data ?? []).map((c) => [c.id as string, nom(c)]));
  const stages: V3Stage[] = (st.data ?? []).map((r) => {
    const id = r.id as string;
    const sea = (seances.data ?? []).filter((s) => s.stage_id === id && !s.annulee);
    const sej = (sejours.data ?? []).filter((s) => s.stage_id === id);
    const personnes = new Set(sej.map((s) => (s.joueur_id ?? s.entraineur_id ?? s.nom_libre) as string));
    return {
      id,
      intitule: r.intitule as string,
      categorie: (r.categorie as string) ?? null,
      sexe: r.sexe as V3StageSexe,
      type: r.type_stage as V3StageType,
      dateDebut: r.date_debut as string,
      dateFin: r.date_fin as string,
      lieu: (r.lieu as string) ?? null,
      objectif: (r.objectif as string) ?? null,
      responsableId: (r.responsable_id as string) ?? null,
      responsableNom: r.responsable_id ? coachNom.get(r.responsable_id as string) ?? null : ((r.responsable_libre as string) ?? null),
      statut: r.statut as V3StageStatut,
      effectifAnnonce: (r.effectif_annonce as number) ?? null,
      hebergement: (r.hebergement as string) ?? null,
      restauration: (r.restauration as string) ?? null,
      transport: (r.transport as string) ?? null,
      materiel: (r.materiel as string) ?? null,
      autresBesoins: (r.autres_besoins as string) ?? null,
      source: (r.source as string) ?? null,
      estime: Boolean(r.donnees_estimees),
      notes: (r.notes as string) ?? null,
      participants: (parts.data ?? [])
        .filter((p) => p.stage_id === id)
        .map((p) => ({
          joueurId: p.joueur_id as string,
          statut: p.statut_participation as V3PartStatut,
          observations: (p.observations as string) ?? null,
        })),
      staff: (staff.data ?? [])
        .filter((s) => s.stage_id === id)
        .map((s) => ({
          entraineurId: (s.entraineur_id as string) ?? null,
          nom: s.entraineur_id ? nom(s.entraineurs as unknown as { prenom: string; nom: string }) : v3NomLibre(String(s.nom_libre ?? "")),
          role: s.role as V3StaffRole,
        })),
      seances: sea.length,
      seancesDetail: sea.map((x) => {
        const [h, m] = String(x.heure_debut ?? "00:00").split(":").map(Number);
        return {
          date: x.date_seance as string,
          debut: (h ?? 0) * 60 + (m ?? 0),
          duree: Number(x.duree_minutes ?? 0),
          terrain: Boolean(x.terrain_id),
          coachs: [x.coach_id, x.coach2_id].filter(Boolean) as string[],
        };
      }),
      minutesTerrains: sea.filter((s) => s.terrain_id).reduce((n, s) => n + Number(s.duree_minutes ?? 0), 0),
      sejours: sej.length,
      hebergesPersonnes: personnes.size,
      chambres: Math.round(sej.reduce((n, s) => n + Number(s.part_chambre ?? 1), 0) * 10) / 10,
      nuitees: sej.reduce((n, s) => n + Number(s.nb_nuitees ?? 0), 0),
      coutHebergement: sej.length ? sej.reduce((n, s) => n + Number(s.montant ?? 0), 0) : null,
    };
  });

  const listeJoueurs: V3StageJoueur[] = (joueurs.data ?? []).map((j) => ({
    id: j.id as string,
    prenom: String(j.prenom ?? ""),
    nom: String(j.nom ?? ""),
    club: (j.club as string) ?? null,
    categorie: (j.categorie_age as string) ?? null,
    sexe: (j.sexe as string) ?? null,
    naissance: (j.date_naissance as string) ?? null,
    permanent: j.statut !== "stage",
  }));

  return {
    ready: true,
    error: null,
    stages,
    joueurs: listeJoueurs,
    coachs: [...coachNom.entries()].map(([id, n]) => ({ id, nom: n })).sort((a, b) => a.nom.localeCompare(b.nom, "fr")),
  };
}
