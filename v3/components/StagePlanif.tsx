"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { appliquerPlanifAction, chargerPlanifAction, disponibiliteAction, type V3PlanifContexte } from "@/v3/lib/stage-planif-actions";
import { V3_COURTS_TENNIS } from "@/v3/lib/lieux";
import { v3NomComplet } from "@/v3/lib/format";
import {
  V3_PLANIF_VIDE,
  v3BesoinTerrains,
  v3GenererSeances,
  v3HeureMinutes,
  v3MinutesHeure,
  v3JoursEntre,
  v3NouvelId,
  type V3CreneauDispo,
  type V3Planif,
  type V3PlanifCreneau,
  type V3PlanifResult,
  type V3TerrainDispo,
} from "@/v3/lib/stage-planif-types";
import type { V3Stage, V3StageJoueur } from "@/v3/lib/stages-types";

const VERT = "#006233";
const ROUGE = "#C1272D";
const MUTED = "#6b7280";
const LINE = "#e7ebe9";
const COULEURS: Record<V3TerrainDispo["statut"], { bg: string; fg: string; bd: string; label: string }> = {
  libre: { bg: "#e7f6ec", fg: "#14532d", bd: "#86d19f", label: "Disponible" },
  partiel: { bg: "#fff4e0", fg: "#92400e", bd: "#f5b65b", label: "Partiellement disponible" },
  occupe: { bg: "#fdecec", fg: "#991b1b", bd: "#f1a3a3", label: "Déjà réservé" },
  indispo: { bg: "#f1f2f3", fg: "#6b7280", bd: "#d1d5db", label: "Non disponible / à confirmer" },
};
const DUREES = [45, 60, 75, 90, 105, 120, 150, 180];
const card: React.CSSProperties = { background: "#fff", border: `1px solid ${LINE}`, borderRadius: 12, padding: 10 };
const titre: React.CSSProperties = { margin: "0 0 6px", fontSize: 12, fontWeight: 800, letterSpacing: ".04em", textTransform: "uppercase", color: MUTED };
const jourFr = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

function nouveauCreneau(axeId: string, debut = "09:00"): V3PlanifCreneau {
  return { id: v3NouvelId(), debut, duree: 90, axeId, libelle: "", joueurIds: null, nbTerrains: null, terrains: [], coachIds: [] };
}

export function StagePlanif({ s, joueurs, onClose }: { s: V3Stage; joueurs: Map<string, V3StageJoueur>; onClose: () => void }) {
  const router = useRouter();
  const [ctx, setCtx] = useState<V3PlanifContexte | null>(null);
  const [planif, setPlanif] = useState<V3Planif>(V3_PLANIF_VIDE);
  const [vue, setVue] = useState<"type" | string>("type");
  const [cibles, setCibles] = useState<string[]>([]);
  const [dispo, setDispo] = useState<V3CreneauDispo[]>([]);
  const [chargeDispo, setChargeDispo] = useState(false);
  const [res, setRes] = useState<V3PlanifResult | null>(null);
  const [etape, setEtape] = useState<"edition" | "recap" | "valide">("edition");
  const [pending, start] = useTransition();
  const dates = useMemo(() => v3JoursEntre(s.dateDebut, s.dateFin), [s.dateDebut, s.dateFin]);
  const participants = useMemo(() => s.participants.map((p) => p.joueurId), [s.participants]);
  const coachs = useMemo(() => {
    const m = new Map<string, string>();
    for (const x of s.staff) if (x.entraineurId) m.set(x.entraineurId, x.nom);
    return [...m.entries()].map(([id, nom]) => ({ id, nom }));
  }, [s.staff]);
  const axeTennis = ctx?.axes.find((a) => a.cle === "tennis")?.id ?? ctx?.axes[0]?.id ?? "";

  useEffect(() => {
    let vivant = true;
    void chargerPlanifAction(s.id).then((c) => {
      if (!vivant) return;
      setCtx(c);
      const p = c.planif ?? { ...V3_PLANIF_VIDE, type: [] };
      if (!p.type.length) {
        const tennis = c.axes.find((a) => a.cle === "tennis")?.id ?? c.axes[0]?.id ?? "";
        p.type = [nouveauCreneau(tennis, "09:00"), nouveauCreneau(tennis, "15:00")];
      }
      setPlanif(p);
      setCibles(dates.filter((d) => !(p.jours[d]?.length)));
    });
    return () => { vivant = false; };
  }, [s.id, dates]);

  const creneauxVue = vue === "type" ? planif.type : planif.jours[vue] ?? [];
  const setCreneaux = (liste: V3PlanifCreneau[]) =>
    setPlanif((p) => (vue === "type" ? { ...p, type: liste } : { ...p, jours: { ...p.jours, [vue]: liste } }));
  const besoin = useCallback(
    (c: V3PlanifCreneau) => v3BesoinTerrains((c.joueurIds ?? participants).length, planif.joueursParTerrain, c.nbTerrains),
    [participants, planif.joueursParTerrain]
  );

  // Disponibilité en temps réel pour la journée affichée.
  const cleDispo = vue === "type" ? "" : JSON.stringify([vue, creneauxVue.map((c) => [c.id, c.debut, c.duree, c.terrains, besoin(c)]), planif.confirmes[vue] ?? []]);
  useEffect(() => {
    if (vue === "type" || !creneauxVue.length) { setDispo([]); return; }
    let vivant = true;
    setChargeDispo(true);
    const t = window.setTimeout(() => {
      void disponibiliteAction({
        date: vue,
        creneaux: creneauxVue.map((c) => ({ id: c.id, debut: c.debut, duree: c.duree, terrains: c.terrains })),
        besoins: Object.fromEntries(creneauxVue.map((c) => [c.id, besoin(c)])),
        stageId: s.id,
        confirmes: planif.confirmes[vue] ?? [],
      }).then((r) => { if (vivant) { setDispo(r.creneaux); setChargeDispo(false); } });
    }, 350);
    return () => { vivant = false; window.clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleDispo]);

  function appliquerType() {
    setPlanif((p) => {
      const jours = { ...p.jours };
      for (const d of cibles) jours[d] = p.type.map((c) => ({ ...c, id: v3NouvelId(), terrains: [] }));
      return { ...p, jours };
    });
    if (cibles[0]) setVue(cibles[0]);
  }

  function attribuerAuto() {
    setCreneaux(creneauxVue.map((c) => {
      const d = dispo.find((x) => x.creneauId === c.id);
      if (!d) return c;
      const libres = d.terrains.filter((t) => t.statut === "libre").map((t) => t.id);
      const garde = c.terrains.filter((t) => libres.includes(t));
      const ajout = libres.filter((t) => !garde.includes(t)).slice(0, Math.max(0, besoin(c) - garde.length));
      return { ...c, terrains: [...garde, ...ajout] };
    }));
  }

  function valider() {
    setRes(null);
    start(async () => {
      const r = await appliquerPlanifAction(s.id, planif);
      setRes(r);
      if (r.ok) {
        setEtape("valide");
        router.refresh();
      }
    });
  }

  // Récapitulatif : exactement les séances qui seront créées (une par terrain).
  const nomTerrain = (id: string | null) => (id ? V3_COURTS_TENNIS.find((t) => t.id === id)?.nom ?? "Terrain" : "Sans terrain");
  const nomCoach = (id: string | null) => (id ? coachs.find((c) => c.id === id)?.nom ?? "" : "");
  const nomAxe = (id: string) => { const a = ctx?.axes.find((x) => x.id === id); return a ? `${a.emoji} ${a.nom}` : ""; };
  const recap = useMemo(() => {
    const seances = v3GenererSeances({ planif, dates: joursPlanifiesMemo(dates, planif), participants, intitule: s.intitule });
    const parJour = new Map<string, typeof seances>();
    for (const x of seances) parJour.set(x.date, [...(parJour.get(x.date) ?? []), x]);
    const manques = joursPlanifiesMemo(dates, planif).flatMap((d) =>
      (planif.jours[d] ?? []).filter((c) => c.terrains.length < besoin(c)).map((c) => `${jourFr(d)} ${c.debut} : ${c.terrains.length}/${besoin(c)} terrain(s)`)
    );
    return { parJour: [...parJour.entries()].sort(([a], [b]) => a.localeCompare(b)), total: seances.length, manques };
  }, [planif, dates, participants, s.intitule, besoin]);

  const joursPlanifies = dates.filter((d) => planif.jours[d]?.length);
  const totalSeances = joursPlanifies.reduce((n, d) => n + (planif.jours[d] ?? []).reduce((m, c) => m + Math.max(1, c.terrains.length), 0), 0);

  return (
    <div className="v3-panel-backdrop" onClick={onClose}>
      <div className="v3-sheet" style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: "min(92dvh, 92vh)", padding: 0, overflow: "hidden" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "14px 14px 0" }}>
          <div style={{ minWidth: 0 }}>
            <p className="v3-h1" style={{ margin: 0, fontSize: 17 }}>{etape === "valide" ? "Stage validé" : etape === "recap" ? "Récapitulatif" : "Planification et terrains"}</p>
            <p style={{ margin: 0, fontSize: 12, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {s.intitule}{s.categorie ? ` · ${s.categorie}` : ""} · {participants.length} joueur{participants.length > 1 ? "s" : ""} · {coachs.length} entraîneur{coachs.length > 1 ? "s" : ""}
            </p>
          </div>
          <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={onClose}>Fermer</button>
        </div>

        <div style={{ display: etape === "edition" ? "flex" : "none", gap: 6, overflowX: "auto", padding: "0 14px 4px", scrollbarWidth: "none" }}>
          <button type="button" onClick={() => setVue("type")} style={onglet(vue === "type")}>Journée type</button>
          {dates.map((d) => (
            <button key={d} type="button" onClick={() => setVue(d)} style={onglet(vue === d)}>
              {jourFr(d)}{planif.jours[d]?.length ? " ●" : ""}
            </button>
          ))}
        </div>

        <div style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", overscrollBehavior: "contain", padding: "0 14px 10px", display: "grid", gap: 10, alignContent: "start" }}>
          {etape !== "edition" ? (
            <Recap
              etape={etape}
              intitule={s.intitule}
              categorie={s.categorie}
              nbJoueurs={participants.length}
              jours={recap.parJour}
              manques={recap.manques}
              nomTerrain={nomTerrain}
              nomCoach={nomCoach}
              nomAxe={nomAxe}
              nomJoueur={(id) => { const j = joueurs.get(id); return j ? v3NomComplet(j.prenom, j.nom) : "Joueur"; }}
              avertissements={etape === "valide" ? res?.avertissements ?? [] : []}
            />
          ) : null}
          {etape === "edition" && !ctx ? <p style={{ fontSize: 13, color: MUTED }}>Chargement…</p> : null}
          {etape === "edition" && ctx && !participants.length ? <p style={{ fontSize: 12.5, color: "#b45309", background: "#fff7ed", borderRadius: 8, padding: "6px 10px", margin: 0 }}>Ajoutez d'abord les participants du stage (Modifier) : ils seront répartis automatiquement sur les terrains.</p> : null}

          {etape === "edition" && ctx ? (
            <section style={{ ...card, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13 }}>
              Joueurs par terrain
              <input className="v3-input" type="number" min={1} max={8} style={{ width: 70 }} value={planif.joueursParTerrain}
                onChange={(e) => setPlanif((p) => ({ ...p, joueursParTerrain: Math.max(1, Math.min(8, Number(e.target.value) || 4)) }))} />
              <span style={{ color: MUTED }}>→ {v3BesoinTerrains(participants.length, planif.joueursParTerrain, null)} terrain(s) pour tout le groupe</span>
            </section>
          ) : null}

          {etape === "edition" && ctx && vue === "type" ? (
            <p style={{ margin: 0, fontSize: 12, color: MUTED }}>Définissez une journée type, puis appliquez-la aux dates voulues. Chaque journée reste ensuite modifiable.</p>
          ) : null}

          {etape === "edition" && ctx && vue !== "type" && !creneauxVue.length ? (
            <section style={{ ...card, textAlign: "center", fontSize: 13, color: MUTED }}>
              Aucune séance ce jour.{" "}
              <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setCreneaux(planif.type.map((c) => ({ ...c, id: v3NouvelId(), terrains: [] })))}>Copier la journée type</button>
            </section>
          ) : null}

          {etape === "edition" && ctx ? creneauxVue.map((c, idx) => {
            const d = dispo.find((x) => x.creneauId === c.id);
            const b = besoin(c);
            const manque = vue !== "type" && c.terrains.length < b;
            const maj = (patch: Partial<V3PlanifCreneau>) => setCreneaux(creneauxVue.map((x) => (x.id === c.id ? { ...x, ...patch } : x)));
            return (
              <section key={c.id} style={{ ...card, display: "grid", gap: 8, borderColor: manque ? "#f5b65b" : LINE }}>
                <div style={{ display: "grid", gridTemplateColumns: "auto auto 1fr auto", gap: 6, alignItems: "center" }}>
                  <input className="v3-input" type="time" step={900} value={c.debut} onChange={(e) => maj({ debut: e.target.value })} style={{ width: 98 }} />
                  <select className="v3-input" value={c.duree} onChange={(e) => maj({ duree: Number(e.target.value) })} style={{ width: 86 }}>
                    {DUREES.map((m) => <option key={m} value={m}>{Math.floor(m / 60)}h{m % 60 ? String(m % 60).padStart(2, "0") : ""}</option>)}
                  </select>
                  <select className="v3-input" value={c.axeId} onChange={(e) => maj({ axeId: e.target.value })} style={{ minWidth: 0 }}>
                    {ctx.axes.map((a) => <option key={a.id} value={a.id}>{a.emoji} {a.nom}</option>)}
                  </select>
                  <button type="button" aria-label="Supprimer la séance" className="v3-btn v3-btn-ghost v3-btn-compact" style={{ color: ROUGE }}
                    onClick={() => setCreneaux(creneauxVue.filter((x) => x.id !== c.id))}>✕</button>
                </div>
                <input className="v3-input" placeholder={`Séance ${idx + 1} (ex. Technique, Matchs, Physique)`} value={c.libelle} onChange={(e) => maj({ libelle: e.target.value })} />

                <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", fontSize: 12.5 }}>
                  <span style={{ color: MUTED }}>Joueurs :</span>
                  <button type="button" style={chip(c.joueurIds == null)} onClick={() => maj({ joueurIds: null })}>Tous ({participants.length})</button>
                  <button type="button" style={chip(c.joueurIds != null)} onClick={() => maj({ joueurIds: c.joueurIds ?? [...participants] })}>Groupe</button>
                  <span style={{ marginLeft: "auto", color: MUTED }}>Terrains
                    <input className="v3-input" type="number" min={0} max={7} value={b} onChange={(e) => maj({ nbTerrains: Number(e.target.value) })} style={{ width: 54, marginLeft: 6, padding: "2px 6px", minHeight: 30 }} />
                    {c.nbTerrains != null ? <button type="button" style={{ border: 0, background: "none", color: VERT, fontSize: 11.5 }} onClick={() => maj({ nbTerrains: null })}>auto</button> : null}
                  </span>
                </div>
                {c.joueurIds != null ? (
                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                    {participants.map((id) => {
                      const on = c.joueurIds!.includes(id);
                      const j = joueurs.get(id);
                      return <button key={id} type="button" style={chip(on, true)} onClick={() => maj({ joueurIds: on ? c.joueurIds!.filter((x) => x !== id) : [...c.joueurIds!, id] })}>{j ? v3NomComplet(j.prenom, j.nom) : "Joueur"}</button>;
                    })}
                  </div>
                ) : null}

                {coachs.length ? (
                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
                    <span style={{ fontSize: 12.5, color: MUTED }}>Entraîneurs :</span>
                    {coachs.map((co) => {
                      const on = c.coachIds.includes(co.id);
                      return <button key={co.id} type="button" style={chip(on, true)} onClick={() => maj({ coachIds: on ? c.coachIds.filter((x) => x !== co.id) : [...c.coachIds, co.id] })}>{co.nom}</button>;
                    })}
                  </div>
                ) : <p style={{ margin: 0, fontSize: 11.5, color: MUTED }}>Aucun entraîneur dans l'encadrement du stage.</p>}

                {vue !== "type" ? (
                  <div style={{ display: "grid", gap: 6 }}>
                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                      {(d?.terrains ?? []).map((t) => {
                        const on = c.terrains.includes(t.id);
                        const k = COULEURS[t.statut];
                        const choisissable = t.statut === "libre" || on;
                        return (
                          <button key={t.id} type="button" disabled={!choisissable} title={`${k.label}${t.occupants.length ? ` — ${t.occupants.join(" ; ")}` : ""}`}
                            onClick={() => maj({ terrains: on ? c.terrains.filter((x) => x !== t.id) : [...c.terrains, t.id] })}
                            style={{ border: `${on ? 2 : 1}px solid ${on ? VERT : k.bd}`, background: on ? VERT : k.bg, color: on ? "#fff" : k.fg, borderRadius: 8, padding: "5px 9px", fontSize: 12, fontWeight: 700, opacity: choisissable ? 1 : 0.85, cursor: choisissable ? "pointer" : "not-allowed" }}>
                            {on ? "✓ " : ""}{t.nom.split(" · ")[0]}
                          </button>
                        );
                      })}
                      {chargeDispo && !d ? <span style={{ fontSize: 12, color: MUTED }}>Vérification…</span> : null}
                    </div>
                    {d?.terrains.some((t) => t.statut !== "libre" && t.occupants.length) ? (
                      <p style={{ margin: 0, fontSize: 11, color: MUTED }}>{d.terrains.filter((t) => t.occupants.length).map((t) => `${t.nom.split(" · ")[0]} : ${t.occupants.join(", ")}`).join(" · ")}</p>
                    ) : null}
                    <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: manque ? "#b45309" : VERT }}>
                      {c.terrains.length}/{b} terrain{b > 1 ? "s" : ""} attribué{c.terrains.length > 1 ? "s" : ""}
                      {manque ? ` — besoin de ${b - c.terrains.length} terrain(s) supplémentaire(s)` : " ✓"}
                    </p>
                    {manque && d?.alternatives.length ? (
                      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center", fontSize: 12 }}>
                        <span style={{ color: MUTED }}>Créneaux avec assez de terrains :</span>
                        {d.alternatives.map((h) => <button key={h} type="button" style={chip(false, true)} onClick={() => maj({ debut: h, terrains: [] })}>{h}</button>)}
                      </div>
                    ) : manque && d ? <p style={{ margin: 0, fontSize: 11.5, color: "#b45309" }}>Aucun autre créneau ce jour avec assez de terrains : prévoir des terrains supplémentaires ou réduire le groupe.</p> : null}
                  </div>
                ) : null}
              </section>
            );
          }) : null}

          {etape === "edition" && ctx ? (
            <button type="button" className="v3-btn v3-btn-ghost" onClick={() => setCreneaux([...creneauxVue, nouveauCreneau(axeTennis, creneauxVue.length ? "15:00" : "09:00")])}>+ Ajouter une séance</button>
          ) : null}

          {etape === "edition" && ctx && vue !== "type" ? (
            <section style={{ ...card, display: "grid", gap: 6, background: "#f8faf9" }}>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" disabled={!dispo.length} onClick={attribuerAuto}>Attribuer les terrains automatiquement</button>
              </div>
              {(dispo[0]?.terrains ?? []).filter((t) => t.supplementaire).map((t) => {
                const ok = (planif.confirmes[vue] ?? []).includes(t.id);
                return (
                  <label key={t.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }}>
                    <input type="checkbox" checked={ok} onChange={(e) => setPlanif((p) => {
                      const l = new Set(p.confirmes[vue] ?? []);
                      if (e.target.checked) l.add(t.id); else l.delete(t.id);
                      return { ...p, confirmes: { ...p.confirmes, [vue]: [...l] } };
                    })} />
                    {t.nom.split(" · ")[0]} : terrain supplémentaire — disponibilité confirmée pour ce jour
                  </label>
                );
              })}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", fontSize: 11, color: MUTED }}>
                {(["libre", "partiel", "occupe", "indispo"] as const).map((k) => (
                  <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 3, background: COULEURS[k].bg, border: `1px solid ${COULEURS[k].bd}` }} />{COULEURS[k].label}
                  </span>
                ))}
              </div>
            </section>
          ) : null}

          {etape === "edition" && ctx && vue === "type" ? (
            <section style={{ ...card, display: "grid", gap: 8 }}>
              <p style={titre}>Appliquer la journée type à</p>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                {dates.map((d) => {
                  const on = cibles.includes(d);
                  return <button key={d} type="button" style={chip(on, true)} onClick={() => setCibles(on ? cibles.filter((x) => x !== d) : [...cibles, d])}>{jourFr(d)}{planif.jours[d]?.length ? " (déjà planifié)" : ""}</button>;
                })}
              </div>
              <button type="button" className="v3-btn v3-btn-primary" disabled={!cibles.length || !planif.type.length} onClick={appliquerType}>
                Appliquer à {cibles.length} jour{cibles.length > 1 ? "s" : ""}
              </button>
              <p style={{ margin: 0, fontSize: 11.5, color: MUTED }}>Les terrains sont ensuite choisis jour par jour, selon la disponibilité réelle.</p>
            </section>
          ) : null}
        </div>

        <div style={{ flex: "0 0 auto", borderTop: `1px solid ${LINE}`, padding: 10, display: "grid", gap: 6, background: "#fff" }}>
          {res && !res.ok ? (
            <div style={{ fontSize: 12.5, borderRadius: 8, padding: "6px 10px", background: "#fdeeee", color: ROUGE, maxHeight: 140, overflowY: "auto" }}>
              <strong>{res.error}</strong>
              {(res.conflits ?? []).map((x, i) => <div key={`c${i}`}>• {x}</div>)}
            </div>
          ) : null}
          {etape === "edition" ? (
            <>
              <button type="button" className="v3-btn v3-btn-primary" disabled={!ctx || !totalSeances} onClick={() => { setRes(null); setEtape("recap"); }}>
                Vérifier avant validation ({joursPlanifies.length} jour{joursPlanifies.length > 1 ? "s" : ""}, {totalSeances} séance{totalSeances > 1 ? "s" : ""}) →
              </button>
              <p style={{ margin: 0, fontSize: 11, color: MUTED, textAlign: "center" }}>Vous verrez le récapitulatif des séances, horaires et courts avant d'enregistrer.</p>
            </>
          ) : etape === "recap" ? (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1.6fr", gap: 8 }}>
              <button type="button" className="v3-btn v3-btn-ghost" disabled={pending} onClick={() => setEtape("edition")}>← Modifier</button>
              <button type="button" className="v3-btn v3-btn-primary" disabled={pending} onClick={valider}>
                {pending ? "Vérification et enregistrement…" : "✓ Confirmer et valider le stage"}
              </button>
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <a className="v3-btn v3-btn-ghost" style={{ textAlign: "center" }} href={`/v3/programme?date=${recap.parJour[0]?.[0] ?? s.dateDebut}`}>Voir le Programme</a>
              <a className="v3-btn v3-btn-ghost" style={{ textAlign: "center" }} href={`/v3/terrains?date=${recap.parJour[0]?.[0] ?? s.dateDebut}`}>Voir les Terrains</a>
              <button type="button" className="v3-btn v3-btn-ghost" onClick={() => { setRes(null); setEtape("edition"); }}>Modifier la planification</button>
              <button type="button" className="v3-btn v3-btn-primary" onClick={onClose}>Terminer</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** « Samedi 19 décembre » : majuscule uniquement en début de libellé. */
function jourLong(d: string): string {
  const t = new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function joursPlanifiesMemo(dates: string[], planif: V3Planif): string[] {
  return dates.filter((d) => planif.jours[d]?.length);
}

function Recap(props: {
  etape: "recap" | "valide";
  intitule: string;
  categorie: string | null;
  nbJoueurs: number;
  jours: [string, ReturnType<typeof v3GenererSeances>][];
  manques: string[];
  nomTerrain: (id: string | null) => string;
  nomCoach: (id: string | null) => string;
  nomAxe: (id: string) => string;
  nomJoueur: (id: string) => string;
  avertissements: string[];
}) {
  const total = props.jours.reduce((n, [, l]) => n + l.length, 0);
  const terrains = new Set(props.jours.flatMap(([, l]) => l.map((x) => x.terrain).filter(Boolean)));
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {props.etape === "valide" ? (
        <section style={{ background: "#e7f6ec", border: "1.5px solid #86d19f", borderRadius: 12, padding: 12, textAlign: "center" }}>
          <p style={{ margin: 0, fontSize: 28 }}>✅</p>
          <p style={{ margin: "2px 0 0", fontWeight: 800, fontSize: 17, color: VERT }}>Stage validé</p>
          <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "#14532d" }}>
            {total} séance{total > 1 ? "s" : ""} ajoutée{total > 1 ? "s" : ""} au Programme du jour · {terrains.size} court{terrains.size > 1 ? "s" : ""} réservé{terrains.size > 1 ? "s" : ""}
          </p>
        </section>
      ) : (
        <section style={{ background: "#fffaf0", border: "1.5px solid #e8b84a", borderRadius: 12, padding: 10 }}>
          <p style={{ margin: 0, fontWeight: 800, fontSize: 15 }}>Récapitulatif avant validation</p>
          <p style={{ margin: "2px 0 0", fontSize: 12.5, color: MUTED }}>Vérifiez les séances, horaires et courts. Rien n'est enregistré tant que vous n'avez pas confirmé.</p>
        </section>
      )}

      <section style={{ ...card, display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, textAlign: "center" }}>
        {[["Jours", props.jours.length], ["Séances", total], ["Courts", terrains.size], ["Joueurs", props.nbJoueurs]].map(([l, v]) => (
          <div key={String(l)}><p style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>{v}</p><p style={{ margin: 0, fontSize: 11, color: MUTED }}>{l}</p></div>
        ))}
      </section>
      <p style={{ margin: 0, fontSize: 13, fontWeight: 700 }}>🏆 {props.intitule}{props.categorie ? ` · ${props.categorie}` : ""}</p>

      {props.manques.length ? (
        <section style={{ background: "#fff7ed", border: "1px solid #f5b65b", borderRadius: 10, padding: "8px 10px", fontSize: 12.5, color: "#92400e" }}>
          <strong>Terrains manquants</strong>
          {props.manques.map((m) => <div key={m}>• {m}</div>)}
        </section>
      ) : null}

      {props.jours.map(([date, seances]) => {
        const parCreneau = new Map<string, typeof seances>();
        for (const x of seances) parCreneau.set(x.creneauId, [...(parCreneau.get(x.creneauId) ?? []), x]);
        return (
          <section key={date} style={{ ...card, display: "grid", gap: 8 }}>
            <p style={{ margin: 0, fontWeight: 800, fontSize: 14 }}>{jourLong(date)}</p>
            {[...parCreneau.values()].sort((a, b) => a[0]!.debut.localeCompare(b[0]!.debut)).map((groupe) => {
              const x = groupe[0]!;
              const fin = v3HeureMinutes(v3MinutesHeure(x.debut) + x.duree);
              const libelle = x.note.includes(" — ") ? x.note.split(" — ").slice(1).join(" — ") : "";
              return (
                <div key={x.creneauId} style={{ borderLeft: `3px solid ${VERT}`, paddingLeft: 8, display: "grid", gap: 4 }}>
                  <p style={{ margin: 0, fontSize: 13.5, fontWeight: 800 }}>
                    {x.debut} – {fin} <span style={{ fontWeight: 600, color: MUTED }}>· {props.nomAxe(x.axe)}{libelle ? ` · ${libelle}` : ""}</span>
                  </p>
                  {groupe.map((g, i) => (
                    <div key={i} style={{ background: "#f6f8f7", borderRadius: 8, padding: "5px 8px", fontSize: 12.5 }}>
                      <strong style={{ color: VERT }}>{props.nomTerrain(g.terrain)}</strong>
                      {[g.coach, g.coach2].filter(Boolean).length ? <span> · 👤 {[g.coach, g.coach2].map((c) => props.nomCoach(c)).filter(Boolean).join(" + ")}</span> : null}
                      <div style={{ color: MUTED, fontSize: 12 }}>{g.joueurs.length} joueur{g.joueurs.length > 1 ? "s" : ""} : {g.joueurs.map(props.nomJoueur).join(", ") || "—"}</div>
                    </div>
                  ))}
                </div>
              );
            })}
          </section>
        );
      })}

      {props.avertissements.length ? (
        <section style={{ background: "#fff7ed", borderRadius: 10, padding: "8px 10px", fontSize: 12.5, color: "#92400e" }}>
          {props.avertissements.map((a) => <div key={a}>⚠ {a}</div>)}
        </section>
      ) : null}
    </div>
  );
}

function onglet(on: boolean): React.CSSProperties {
  return { flex: "0 0 auto", border: `1px solid ${on ? VERT : LINE}`, background: on ? VERT : "#fff", color: on ? "#fff" : "#1f2937", borderRadius: 99, padding: "5px 11px", fontSize: 12.5, fontWeight: 700, whiteSpace: "nowrap" };
}

function chip(on: boolean, petit = false): React.CSSProperties {
  return { border: `1px solid ${on ? VERT : LINE}`, background: on ? "#e7f3ec" : "#fff", color: on ? VERT : "#374151", borderRadius: 99, padding: petit ? "3px 9px" : "4px 10px", fontSize: petit ? 12 : 12.5, fontWeight: 700 };
}
