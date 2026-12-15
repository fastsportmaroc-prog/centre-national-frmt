"use server";

import { revalidatePath } from "next/cache";
import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { v3Peut } from "./acces.server";
import { V3_INFRA, V3_COURTS_TENNIS_IDS } from "./lieux";
import { v3LogError } from "./log";
import { v3IntervallesOccupes } from "./occupancy.server";
import {
  v3BesoinTerrains,
  v3GenererSeances,
  v3HeureMinutes,
  v3JoursEntre,
  v3MinutesHeure,
  type V3CreneauDispo,
  type V3Planif,
  type V3PlanifCreneau,
  type V3PlanifResult,
  type V3TerrainDispo,
} from "./stage-planif-types";

/** Courts utilisables pour les stages. Le court 4 est un terrain supplémentaire : à confirmer avant usage. */
const SUPPLEMENTAIRES = new Set<string>([V3_INFRA.COURT_4]);

export type V3PlanifContexte = {
  ok: boolean;
  error: string | null;
  planif: V3Planif | null;
  axes: { id: string; nom: string; emoji: string; cle: string }[];
};

export async function chargerPlanifAction(stageId: string): Promise<V3PlanifContexte> {
  if (!(await v3Peut("stages", "voir"))) return { ok: false, error: "Accès refusé.", planif: null, axes: [] };
  const db = await getSupabaseServerDataClient();
  const [st, ax] = await Promise.all([
    db.from("app_stages").select("planification, joueurs_par_terrain").eq("id", stageId).maybeSingle(),
    db.from("app_axes").select("id, nom, emoji, cle").order("nom"),
  ]);
  if (st.error) return { ok: false, error: st.error.message, planif: null, axes: [] };
  const brut = (st.data?.planification as V3Planif | null) ?? null;
  const planif: V3Planif | null = brut
    ? { joueursParTerrain: brut.joueursParTerrain ?? st.data?.joueurs_par_terrain ?? 4, type: brut.type ?? [], jours: brut.jours ?? {}, confirmes: brut.confirmes ?? {} }
    : null;
  return {
    ok: true,
    error: null,
    planif,
    axes: ((ax.data ?? []) as { id: string; nom: string; emoji: string | null; cle: string | null }[]).map((a) => ({ id: a.id, nom: a.nom, emoji: a.emoji ?? "•", cle: a.cle ?? "" })),
  };
}

async function dispoJour(date: string, creneaux: Pick<V3PlanifCreneau, "id" | "debut" | "duree" | "terrains">[], stageId: string | null, confirmes: string[], besoins: Map<string, number>): Promise<V3CreneauDispo[]> {
  const { terrains, occupes } = await v3IntervallesOccupes(date, { excludeStageId: stageId });
  const courts = terrains.filter((t) => V3_COURTS_TENNIS_IDS.includes(t.id));
  const statut = (t: (typeof courts)[number], debut: number, fin: number): V3TerrainDispo => {
    const supp = SUPPLEMENTAIRES.has(t.id);
    const occ = (occupes.get(t.id) ?? []).filter((o) => o.debut < fin && debut < o.fin);
    let s: V3TerrainDispo["statut"] = "libre";
    if ((t.statut && t.statut !== "disponible") || (supp && !confirmes.includes(t.id))) s = "indispo";
    else if (occ.length) {
      const couvert = new Array(fin - debut).fill(false);
      for (const o of occ) for (let m = Math.max(debut, o.debut); m < Math.min(fin, o.fin); m++) couvert[m - debut] = true;
      s = couvert.every(Boolean) ? "occupe" : "partiel";
    }
    return { id: t.id, nom: t.nom, statut: s, supplementaire: supp, occupants: [...new Set(occ.map((o) => `${v3HeureMinutes(o.debut)}–${v3HeureMinutes(o.fin)} ${o.label}`))] };
  };
  // Les créneaux du même stage le même jour se bloquent aussi entre eux.
  return creneaux.map((c) => {
    const debut = v3MinutesHeure(c.debut);
    const fin = debut + Math.max(1, c.duree);
    const autres = creneaux.filter((x) => x.id !== c.id && v3MinutesHeure(x.debut) < fin && debut < v3MinutesHeure(x.debut) + x.duree);
    const pris = new Set(autres.flatMap((x) => x.terrains));
    const liste = courts.map((t) => {
      const d = statut(t, debut, fin);
      if (d.statut === "libre" && pris.has(t.id)) return { ...d, statut: "occupe" as const, occupants: [...d.occupants, "Autre créneau de ce stage"] };
      return d;
    });
    const besoin = besoins.get(c.id) ?? 0;
    const alternatives: string[] = [];
    if (liste.filter((t) => t.statut === "libre").length < besoin) {
      const candidats: { h: number; ecart: number }[] = [];
      for (let h = 7 * 60; h + c.duree <= 21 * 60; h += 30) {
        if (h === debut) continue;
        const libres = courts.filter((t) => statut(t, h, h + c.duree).statut === "libre").length;
        if (libres >= besoin) candidats.push({ h, ecart: Math.abs(h - debut) });
      }
      candidats.sort((a, b) => a.ecart - b.ecart).slice(0, 4).forEach((x) => alternatives.push(v3HeureMinutes(x.h)));
    }
    return { creneauId: c.id, terrains: liste, alternatives };
  });
}

/** Disponibilité des terrains pour les créneaux d'une journée (vert / orange / rouge / gris). */
export async function disponibiliteAction(params: {
  date: string;
  creneaux: Pick<V3PlanifCreneau, "id" | "debut" | "duree" | "terrains">[];
  besoins: Record<string, number>;
  stageId: string | null;
  confirmes: string[];
}): Promise<{ ok: boolean; error: string | null; creneaux: V3CreneauDispo[] }> {
  if (!(await v3Peut("stages", "voir"))) return { ok: false, error: "Accès refusé.", creneaux: [] };
  try {
    return { ok: true, error: null, creneaux: await dispoJour(params.date, params.creneaux, params.stageId, params.confirmes, new Map(Object.entries(params.besoins))) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), creneaux: [] };
  }
}

type StageRow = { id: string; intitule: string; date_debut: string; date_fin: string; statut: string; joueurs_par_terrain: number | null; planification: V3Planif | null };

/** Valide la planification : vérifie chaque date, puis crée les séances du Programme en une seule transaction. */
async function appliquer(stageId: string, planifEntree: V3Planif | null): Promise<V3PlanifResult> {
  const db = await getSupabaseServerDataClient();
  const { data: st, error } = await db
    .from("app_stages")
    .select("id, intitule, date_debut, date_fin, statut, joueurs_par_terrain, planification")
    .eq("id", stageId)
    .maybeSingle();
  if (error || !st) return { ok: false, error: error?.message ?? "Stage introuvable." };
  const stage = st as StageRow;
  const planif = planifEntree ?? stage.planification;
  if (!planif) return { ok: true, error: null, seances: 0 };

  const dates = v3JoursEntre(stage.date_debut, stage.date_fin);
  const jours: Record<string, V3PlanifCreneau[]> = {};
  for (const d of dates) if (planif.jours?.[d]?.length) jours[d] = planif.jours[d]!;
  const propre: V3Planif = { ...planif, jours };

  const { data: parts } = await db.from("app_stage_participants").select("joueur_id").eq("stage_id", stageId);
  const participants = [...new Set((parts ?? []).map((p) => p.joueur_id as string))];
  const conflits: string[] = [];
  const avertissements: string[] = [];

  for (const [date, creneaux] of Object.entries(jours)) {
    const besoins = new Map(creneaux.map((c) => [c.id, v3BesoinTerrains((c.joueurIds ?? participants).length, propre.joueursParTerrain, c.nbTerrains)]));
    const dispo = await dispoJour(date, creneaux, stageId, propre.confirmes?.[date] ?? [], besoins);
    const dFr = new Date(`${date}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
    for (const c of creneaux) {
      if (!c.axeId) conflits.push(`${dFr} ${c.debut} : activité non choisie.`);
      const d = dispo.find((x) => x.creneauId === c.id);
      for (const t of c.terrains) {
        const info = d?.terrains.find((x) => x.id === t);
        if (!info) conflits.push(`${dFr} ${c.debut} : terrain inconnu.`);
        else if (info.statut !== "libre") conflits.push(`${dFr} ${c.debut} : ${info.nom} ${info.statut === "indispo" ? "non disponible (à confirmer)" : `déjà réservé (${info.occupants.join(", ")})`}.`);
      }
      const besoin = besoins.get(c.id) ?? 0;
      if (c.terrains.length < besoin) {
        avertissements.push(`${dFr} ${c.debut} : ${c.terrains.length}/${besoin} terrain(s) attribué(s) — besoin supplémentaire de ${besoin - c.terrains.length}.${d?.alternatives.length ? ` Créneaux possibles : ${d.alternatives.join(", ")}.` : ""}`);
      }
    }
  }
  if (conflits.length) return { ok: false, error: "Des terrains ne sont pas disponibles. Rien n'a été enregistré.", conflits, avertissements };

  const seances = v3GenererSeances({ planif: propre, dates: Object.keys(jours), participants, intitule: stage.intitule });

  // Conflits d'entraîneurs et de joueurs avec les autres séances (avertissements).
  const parDate = new Map<string, typeof seances>();
  for (const s of seances) parDate.set(s.date, [...(parDate.get(s.date) ?? []), s]);
  for (const [date, liste] of parDate) {
    const { data: autres } = await db
      .from("app_seances")
      .select("id, heure_debut, duree_minutes, coach_id, coach2_id, stage_id, stage_planif")
      .eq("date_seance", date)
      .eq("annulee", false);
    const ext = (autres ?? []).filter((a) => !(a.stage_id === stageId && a.stage_planif));
    if (!ext.length) continue;
    const { data: liens } = await db.from("app_seance_joueurs").select("seance_id, joueur_id").in("seance_id", ext.map((a) => a.id as string));
    for (const s of liste) {
      const d0 = v3MinutesHeure(s.debut), d1 = d0 + s.duree;
      for (const a of ext) {
        const a0 = v3MinutesHeure(String(a.heure_debut)), a1 = a0 + Number(a.duree_minutes ?? 60);
        if (!(a0 < d1 && d0 < a1)) continue;
        const coachs = [a.coach_id, a.coach2_id].filter(Boolean);
        if ((s.coach && coachs.includes(s.coach)) || (s.coach2 && coachs.includes(s.coach2))) avertissements.push(`${date} ${s.debut} : un entraîneur a déjà une séance sur ce créneau.`);
        const jj = (liens ?? []).filter((l) => l.seance_id === a.id && s.joueurs.includes(l.joueur_id as string));
        if (jj.length) avertissements.push(`${date} ${s.debut} : ${jj.length} joueur(s) déjà programmé(s) sur ce créneau.`);
      }
    }
  }

  const { data: res, error: rpcError } = await db.rpc("app_stage_appliquer_planif", {
    p_stage: stageId,
    p_seances: seances.map(({ creneauId: _c, ...s }) => s),
    p_planif: propre,
    p_jpt: propre.joueursParTerrain,
  });
  if (rpcError) {
    v3LogError("app_stage_appliquer_planif", rpcError);
    const msg = rpcError.message.includes("CONFLIT_TERRAIN")
      ? `Un terrain vient d'être réservé par quelqu'un d'autre (${rpcError.message.replace("CONFLIT_TERRAIN: ", "")}). Rien n'a été enregistré : vérifiez à nouveau.`
      : rpcError.message;
    return { ok: false, error: msg, conflits: [], avertissements };
  }
  revalidatePath("/v3/stages");
  revalidatePath("/v3/programme");
  revalidatePath("/v3/terrains");
  return { ok: true, error: null, seances: Number((res as { seances?: number } | null)?.seances ?? seances.length), avertissements: [...new Set(avertissements)] };
}

export async function appliquerPlanifAction(stageId: string, planif: V3Planif): Promise<V3PlanifResult> {
  if (!(await v3Peut("stages", "modifier"))) return { ok: false, error: "Action non autorisée pour ce compte." };
  if (!(await v3Peut("programme", "ajouter"))) return { ok: false, error: "Ce compte n'a pas le droit d'ajouter des séances au Programme." };
  try {
    return await appliquer(stageId, planif);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Après modification d'un stage (dates, participants, statut) : répercute sur le Programme et les terrains. */
export async function v3ResynchroniserStage(stageId: string, statutAvant: string | null, statutApres: string): Promise<string | null> {
  if (!(await v3Peut("stages", "modifier"))) return "Action non autorisée pour ce compte.";
  const db = await getSupabaseServerDataClient();
  const inactif = (s: string | null) => s === "annule" || s === "reporte";
  if (inactif(statutApres)) {
    const { error } = await db.rpc("app_stage_activer_seances", { p_stage: stageId, p_actif: false });
    return error ? `Séances du stage non libérées : ${error.message}` : null;
  }
  const res = await appliquer(stageId, null);
  if (!res.ok) {
    if (inactif(statutAvant)) return `Stage réactivé, mais ses séances restent annulées : ${res.error ?? ""} ${(res.conflits ?? []).join(" ")}`.trim();
    return `Planification non mise à jour : ${res.error ?? ""} ${(res.conflits ?? []).join(" ")}`.trim();
  }
  return res.avertissements?.length ? res.avertissements.join(" ") : null;
}
