"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useAcces, usePeut } from "./AccesProvider";
import { v3NomComplet } from "@/v3/lib/format";
import { StagePlanif } from "./StagePlanif";
import { v3PeutClient } from "@/v3/lib/modules";
import { saveStageAction, statutParticipationAction, supprimerStageAction, type V3StageInput } from "@/v3/lib/stages-actions";
import {
  V3_PART_STATUTS,
  V3_PERIODES,
  V3_STAFF_ROLES,
  V3_STAGE_CATEGORIES,
  V3_STAGE_SEXES,
  V3_STAGE_STATUTS,
  V3_STAGE_TYPES,
  v3FormatDH,
  v3JoursStage,
  v3PeriodeStage,
  v3StageDansPeriode,
  type V3PartStatut,
  type V3Periode,
  type V3Stage,
  type V3StageJoueur,
  type V3StagesLoad,
  type V3StaffRole,
} from "@/v3/lib/stages-types";
import {
  h,
  v3Agreger,
  v3Bornes,
  v3CleClub,
  v3LibellePeriode,
  v3MinutesStage,
  v3Mois,
  v3MoisCourt,
  v3StatsCategories,
  v3StatsClubs,
  v3StatsCoachs,
  type V3CatStat,
  type V3ClubStat,
  type V3CoachStat,
} from "@/v3/lib/stages-analytics";

/* ------------------------------ Design ------------------------------ */
const VERT = "#006233";
const ROUGE = "#C1272D";
const MUTED = "#6b7280";
const LINE = "#e7ebe9";
const card: React.CSSProperties = { background: "#fff", border: `1px solid ${LINE}`, borderRadius: 12, padding: 12 };
const chip = (on: boolean): React.CSSProperties => ({
  border: `1px solid ${on ? VERT : LINE}`,
  background: on ? VERT : "#fff",
  color: on ? "#fff" : "#1f2937",
  borderRadius: 999,
  padding: "7px 13px",
  minHeight: 36,
  fontSize: 12.5,
  fontWeight: 600,
  whiteSpace: "nowrap",
  flex: "0 0 auto",
});
const badge = (bg: string, fg: string): React.CSSProperties => ({
  background: bg, color: fg, borderRadius: 6, padding: "1px 6px", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap",
});
const sectionTitre: React.CSSProperties = { margin: "0 0 8px", fontSize: 12, fontWeight: 800, letterSpacing: ".04em", textTransform: "uppercase", color: MUTED };
const row: React.CSSProperties = { display: "flex", alignItems: "center", gap: 8, padding: "8px 2px", borderBottom: `1px solid ${LINE}`, background: "none", width: "100%", textAlign: "left", cursor: "pointer", border: 0, borderBlockEnd: `1px solid ${LINE}` };
const STATUT_POINT: Record<string, string> = { realise: VERT, programme: "#2563eb", annule: ROUGE, reporte: "#d97706" };
/** Majuscule en début de libellé uniquement (écriture française). */
const maj = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const nomJ = (j?: V3StageJoueur) => (j ? v3NomComplet(j.prenom, j.nom) : "—");
const fmtDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const nf = (n: number) => n.toLocaleString("fr-FR");

function HBars({ items, unite = "", onClick }: { items: { k: string; label: string; v: number; sub?: string }[]; unite?: string; onClick?: (k: string) => void }) {
  const max = Math.max(1, ...items.map((i) => i.v));
  if (!items.length) return <p style={{ margin: 0, fontSize: 13, color: MUTED }}>Aucune donnée sur la période.</p>;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 6 }}>
      {items.map((i) => (
        <button key={i.k} type="button" onClick={onClick ? () => onClick(i.k) : undefined}
          style={{ display: "grid", gridTemplateColumns: "minmax(0,38%) 1fr auto", alignItems: "center", gap: 8, background: "none", border: 0, padding: 0, textAlign: "left", cursor: onClick ? "pointer" : "default" }}>
          <span style={{ fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.label}</span>
          <span style={{ height: 8, background: "#f1f4f2", borderRadius: 99, overflow: "hidden" }}>
            <span style={{ display: "block", height: "100%", width: `${(i.v / max) * 100}%`, background: VERT, borderRadius: 99 }} />
          </span>
          <span style={{ fontSize: 12, fontWeight: 700, minWidth: 34, textAlign: "right" }}>
            {nf(i.v)}{unite}{i.sub ? <span style={{ fontWeight: 400, color: MUTED }}> {i.sub}</span> : null}
          </span>
        </button>
      ))}
    </div>
  );
}

function Colonnes({ data }: { data: { k: string; v: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.v));
  if (!data.length) return <p style={{ margin: 0, fontSize: 13, color: MUTED }}>Aucune donnée sur la période.</p>;
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 92, overflowX: "auto" }}>
      {data.map((d) => (
        <div key={d.k} style={{ flex: "1 0 22px", display: "grid", justifyItems: "center", gap: 3 }}>
          <span style={{ fontSize: 10.5, fontWeight: 700 }}>{d.v || ""}</span>
          <span style={{ width: "70%", maxWidth: 26, height: `${(d.v / max) * 56 + (d.v ? 4 : 1)}px`, background: d.v ? VERT : LINE, borderRadius: 4 }} />
          <span style={{ fontSize: 10, color: MUTED }}>{v3MoisCourt(d.k)}</span>
        </div>
      ))}
    </div>
  );
}

function Kpi({ l, v, sub }: { l: string; v: string; sub?: string }) {
  return (
    <div style={{ ...card, padding: "10px 12px" }}>
      <p style={{ margin: 0, fontSize: 11.5, color: MUTED, fontWeight: 600 }}>{l}</p>
      <p style={{ margin: "2px 0 0", fontSize: 22, fontWeight: 800, color: "#111827", lineHeight: 1.1 }}>{v}</p>
      {sub ? <p style={{ margin: "2px 0 0", fontSize: 11, color: MUTED }}>{sub}</p> : null}
    </div>
  );
}

function Feuille({ titre, onClose, children }: { titre: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="v3-panel-backdrop" onClick={onClose}>
      <div className="v3-sheet" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12, maxHeight: "90vh", overflowY: "auto", overflowX: "hidden" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <p className="v3-h1" style={{ margin: 0, fontSize: 18 }}>{titre}</p>
          <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={onClose}>Fermer</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Mini({ items }: { items: [string, string][] }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(92px, 1fr))", gap: 6 }}>
      {items.map(([l, v]) => (
        <div key={l} style={{ background: "#f6f8f7", borderRadius: 10, padding: "6px 8px" }}>
          <p style={{ margin: 0, fontSize: 10.5, color: MUTED }}>{l}</p>
          <p style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>{v}</p>
        </div>
      ))}
    </div>
  );
}

type Onglet = "vue" | "stages" | "categories" | "clubs" | "coachs" | "participants";
const ONGLETS: [Onglet, string][] = [["vue", "Vue d'ensemble"], ["stages", "Stages"], ["categories", "Catégories"], ["clubs", "Clubs"], ["coachs", "Entraîneurs"], ["participants", "Participants"]];
/** Sous-onglet → rubrique de permission. */
const ONGLET_MODULE: Record<Onglet, string> = { vue: "stages.vue", stages: "stages.liste", categories: "stages.categories", clubs: "stages.clubs", coachs: "stages.entraineurs", participants: "stages.participants" };

export function StagesView({ load, today }: { load: V3StagesLoad; today: string }) {
  const router = useRouter();
  const [periode, setPeriode] = useState<V3Periode>("lancement");
  const [offset, setOffset] = useState(0);
  const [perso, setPerso] = useState({ du: "", au: "" });
  const acces = useAcces();
  const onglets = ONGLETS.filter(([k]) => !acces || v3PeutClient(acces, ONGLET_MODULE[k], "acces"));
  const peutExporter = usePeut("stages", "exporter");
  const peutAjouter = usePeut("stages", "ajouter");
  const [onglet, setOnglet] = useState<Onglet>(onglets[0]?.[0] ?? "vue");
  const [fiche, setFiche] = useState<V3Stage | null>(null);
  const [planifId, setPlanifId] = useState<string | null>(null);
  const [form, setForm] = useState<V3Stage | "new" | null>(null);
  const [rapportOuvert, setRapportOuvert] = useState(false);

  const joueurs = useMemo(() => new Map(load.joueurs.map((j) => [j.id, j])), [load.joueurs]);
  const coachNoms = useMemo(() => new Map(load.coachs.map((c) => [c.id, c.nom])), [load.coachs]);
  const bornes = v3Bornes(periode, today, offset, perso);
  const stages = useMemo(
    () => load.stages.filter((s) => v3StageDansPeriode(s, bornes.du, bornes.au)),
    [load.stages, bornes.du, bornes.au]
  );
  const agg = useMemo(() => v3Agreger(stages, joueurs), [stages, joueurs]);

  if (!load.ready) {
    return <div style={card}><p className="v3-h1">Stages nationaux</p><p>Module indisponible : {load.error ?? "données non chargées"}.</p></div>;
  }
  const navigable = periode !== "lancement" && periode !== "perso";

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12, minWidth: 0, overflowX: "hidden" }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "#0f172a" }}>Stages nationaux</p>
          <p style={{ margin: 0, fontSize: 12, color: MUTED }}>Pilotage de l'activité de formation et de détection</p>
        </div>
        <div style={{ display: "flex", gap: 6, flex: "0 0 auto" }}>
          {peutExporter ? <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setRapportOuvert(true)}>Rapport</button> : null}
          {peutAjouter ? <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={() => setForm("new")}>+ Stage</button> : null}
        </div>
      </header>

      <div style={{ ...card, padding: 8, display: "grid", gap: 8, position: "sticky", top: 0, zIndex: 5 }}>
        <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none" }}>
          {(Object.keys(V3_PERIODES) as V3Periode[]).map((p) => (
            <button key={p} type="button" style={chip(periode === p)} onClick={() => { setPeriode(p); setOffset(0); }}>{V3_PERIODES[p]}</button>
          ))}
        </div>
        {navigable ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <button type="button" className="v3-icon-btn" aria-label="Période précédente" onClick={() => setOffset((o) => o - 1)}>‹</button>
            <strong style={{ fontSize: 14 }}>{maj(v3LibellePeriode(periode, bornes))}</strong>
            <button type="button" className="v3-icon-btn" aria-label="Période suivante" onClick={() => setOffset((o) => o + 1)}>›</button>
          </div>
        ) : periode === "perso" ? (
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 6 }}>
            <input type="date" className="v3-input" value={perso.du} onChange={(e) => setPerso((x) => ({ ...x, du: e.target.value }))} />
            <input type="date" className="v3-input" value={perso.au} onChange={(e) => setPerso((x) => ({ ...x, au: e.target.value }))} />
          </div>
        ) : null}
        <div style={{ display: "flex", gap: 4, overflowX: "auto", scrollbarWidth: "none", borderTop: `1px solid ${LINE}`, paddingTop: 8 }}>
          {onglets.map(([k, l]) => (
            <button key={k} type="button" onClick={() => setOnglet(k)}
              style={{ flex: "0 0 auto", border: 0, background: "none", padding: "8px 10px", minHeight: 40, fontSize: 13, fontWeight: onglet === k ? 800 : 600, color: onglet === k ? VERT : MUTED, borderBottom: `2px solid ${onglet === k ? VERT : "transparent"}` }}>
              {l}
            </button>
          ))}
        </div>
      </div>

      {!onglets.length ? <p style={{ fontSize: 13, color: MUTED }}>Aucune vue de cette rubrique n'est autorisée pour ce compte.</p>
        : onglet === "vue" ? <VueEnsemble stages={stages} agg={agg} joueurs={joueurs} coachNoms={coachNoms} onStage={setFiche} onOnglet={setOnglet} />
        : onglet === "stages" ? <OngletStages stages={stages} joueurs={joueurs} today={today} onStage={setFiche} onAjouter={peutAjouter ? () => setForm("new") : undefined} />
        : onglet === "categories" ? <OngletCategories stages={stages} joueurs={joueurs} coachNoms={coachNoms} onStage={setFiche} />
        : onglet === "clubs" ? <OngletClubs stages={stages} joueurs={joueurs} />
        : onglet === "coachs" ? <OngletCoachs stages={stages} coachNoms={coachNoms} joueurs={joueurs} onStage={setFiche} />
        : <OngletParticipants stages={stages} allStages={load.stages} joueurs={joueurs} today={today} onStage={setFiche} />}

      {fiche ? (
        <FicheStage s={load.stages.find((x) => x.id === fiche.id) ?? fiche} joueurs={joueurs}
          onClose={() => setFiche(null)} onEdit={() => { setForm(fiche); setFiche(null); }} onChanged={() => router.refresh()}
          onPlanifier={() => { setPlanifId(fiche.id); setFiche(null); }} />
      ) : null}
      {form ? (
        <FormStage initial={form === "new" ? null : form} load={load} onClose={() => setForm(null)}
          onSaved={(id, nouveau) => { setForm(null); router.refresh(); if (nouveau && id) setPlanifId(id); }} />
      ) : null}
      {planifId && load.stages.find((x) => x.id === planifId) ? (
        <StagePlanif s={load.stages.find((x) => x.id === planifId)!} joueurs={joueurs} onClose={() => setPlanifId(null)} />
      ) : null}
      {rapportOuvert ? (
        <Rapports stages={stages} periodeLabel={v3LibellePeriode(periode, bornes)} joueurs={joueurs} coachNoms={coachNoms} onClose={() => setRapportOuvert(false)} />
      ) : null}
    </div>
  );
}

/* --------------------------- Vue d'ensemble --------------------------- */
function VueEnsemble({ stages, agg, joueurs, coachNoms, onStage, onOnglet }: {
  stages: V3Stage[]; agg: ReturnType<typeof v3Agreger>; joueurs: Map<string, V3StageJoueur>; coachNoms: Map<string, string>;
  onStage: (s: V3Stage) => void; onOnglet: (o: Onglet) => void;
}) {
  const actifs = stages.filter((s) => s.statut !== "annule" && s.statut !== "reporte");
  const mois = v3Mois(actifs).map((k) => ({ k, v: actifs.filter((s) => s.dateDebut.startsWith(k)).length }));
  const cats = v3StatsCategories(stages, joueurs);
  const { clubs, sansClub } = v3StatsClubs(stages, joueurs);
  const coachs = v3StatsCoachs(stages, coachNoms).filter((c) => [...c.roles].some((r) => r !== "administratif"));
  const derniers = [...actifs].filter((s) => s.statut === "realise").sort((a, b) => b.dateDebut.localeCompare(a.dateDebut)).slice(0, 5);
  const avecCout = actifs.filter((s) => s.coutHebergement != null);
  const prog = stages.filter((s) => s.statut === "programme").length;
  const totalPart = agg.participations + agg.nonNominatives;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
        <Kpi l="Stages effectués" v={nf(agg.realises)} sub={prog ? `+ ${prog} programmé${prog > 1 ? "s" : ""}` : `${agg.jours} journées`} />
        <Kpi l="Participations" v={nf(totalPart)} sub={agg.nonNominatives ? `dont ${agg.nonNominatives} non nominatives` : "toutes nominatives"} />
        <Kpi l="Joueurs identifiés" v={nf(agg.joueurs.size)} sub={`${agg.clubs.size} club${agg.clubs.size > 1 ? "s" : ""} renseigné${agg.clubs.size > 1 ? "s" : ""}`} />
        <Kpi l="Heures de stage" v={`${nf(h(agg.minutesStage))} h`} sub="durée réelle d'activité" />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: 10 }}>
        <section style={card}><p style={sectionTitre}>Évolution mensuelle des stages</p><Colonnes data={mois} /></section>
        <section style={card}>
          <p style={sectionTitre}>Stages par catégorie</p>
          <HBars items={[...cats].sort((a, b) => b.agg.stages.length - a.agg.stages.length).map((c) => ({ k: c.cat, label: c.cat, v: c.agg.stages.length }))} onClick={() => onOnglet("categories")} />
        </section>
        <section style={card}>
          <p style={sectionTitre}>Top 5 clubs (joueurs différents)</p>
          <HBars items={[...clubs].sort((a, b) => b.joueurs.size - a.joueurs.size).slice(0, 5).map((c) => ({ k: c.cle, label: c.nom, v: c.joueurs.size }))} onClick={() => onOnglet("clubs")} />
          {sansClub ? <p style={{ margin: "6px 0 0", fontSize: 11, color: MUTED }}>{sansClub} joueur(s) sans club renseigné, non comptés.</p> : null}
        </section>
        <section style={card}>
          <p style={sectionTitre}>Top 5 encadrants mobilisés</p>
          <HBars items={[...coachs].sort((a, b) => b.stages.length - a.stages.length || (b.minutes ?? 0) - (a.minutes ?? 0)).slice(0, 5).map((c) => ({ k: c.cle, label: c.nom, v: c.stages.length, sub: c.minutes != null ? `· ${h(c.minutes)} h` : undefined }))} onClick={() => onOnglet("coachs")} />
        </section>
        <section style={card}>
          <p style={sectionTitre}>Heures de stage par catégorie</p>
          <HBars unite=" h" items={[...cats].sort((a, b) => b.agg.minutesStage - a.agg.minutesStage).map((c) => ({ k: c.cat, label: c.cat, v: h(c.agg.minutesStage) }))} onClick={() => onOnglet("categories")} />
        </section>
        <section style={card}>
          <p style={sectionTitre}>Derniers stages réalisés</p>
          {derniers.length ? derniers.map((s) => <LigneStage key={s.id} s={s} onOpen={() => onStage(s)} />) : <p style={{ margin: 0, fontSize: 13, color: MUTED }}>Aucun stage réalisé sur la période.</p>}
        </section>
      </div>

      <details style={card}>
        <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 14 }}>Ressources et logistique</summary>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 4, marginTop: 8, fontSize: 13 }}>
          <p style={{ margin: 0 }}>Heures terrains : <strong>{nf(h(agg.minutesTerrains))} h</strong> <span style={{ color: MUTED }}>(durée × terrains mobilisés)</span></p>
          <p style={{ margin: 0 }}>Nuitées liées aux stages : <strong>{nf(actifs.reduce((n, s) => n + s.nuitees, 0))}</strong> <span style={{ color: MUTED }}>({actifs.filter((s) => s.sejours).length} stage(s) avec hébergement)</span></p>
          <p style={{ margin: 0 }}>Coût d'hébergement connu : <strong>{avecCout.length ? v3FormatDH(avecCout.reduce((n, s) => n + (s.coutHebergement ?? 0), 0)) : "non renseigné"}</strong>{avecCout.length ? <span style={{ color: MUTED }}> ({avecCout.length} stage(s) ; les autres ne sont pas comptés à zéro)</span> : null}</p>
          <p style={{ margin: 0 }}>Présences confirmées : <strong>{agg.presences ? nf(agg.presences) : "non renseignées"}</strong> <span style={{ color: MUTED }}>sur {nf(agg.participations)} convocations nominatives</span></p>
          <p style={{ margin: 0, color: MUTED }}>Repas et autres dépenses : non renseignés dans les stages.</p>
        </div>
      </details>
    </div>
  );
}

function LigneStage({ s, onOpen }: { s: V3Stage; onOpen: () => void }) {
  const nb = s.participants.length || s.effectifAnnonce || 0;
  return (
    <button type="button" onClick={onOpen} style={{ ...row }}>
      <span style={{ width: 8, height: 8, borderRadius: 99, background: STATUT_POINT[s.statut] ?? MUTED, flex: "0 0 auto" }} title={V3_STAGE_STATUTS[s.statut]} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", fontSize: 13.5, fontWeight: 700, overflow: "hidden", overflowWrap: "anywhere", lineHeight: 1.3 }}>
          {s.intitule}{s.estime ? <span title="Données historiques en partie estimées — détails dans la fiche" style={{ color: "#b45309", marginLeft: 4, fontSize: 11 }}>ⓘ</span> : null}
        </span>
        <span style={{ display: "block", fontSize: 11.5, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {v3PeriodeStage(s)}{s.responsableNom ? ` · ${s.responsableNom}` : ""}
        </span>
      </span>
      {s.categorie ? <span style={badge("#eef4f1", VERT)}>{s.categorie}</span> : null}
      <span style={{ fontSize: 12, fontWeight: 700, minWidth: 28, textAlign: "right" }} title={!s.participants.length && s.effectifAnnonce ? "effectif annoncé, non nominatif" : "participants"}>
        {nb || "—"}{!s.participants.length && s.effectifAnnonce ? "*" : ""}
      </span>
    </button>
  );
}

/* ------------------------------ Stages ------------------------------ */
function OngletStages({ stages, joueurs, today, onStage, onAjouter }: { stages: V3Stage[]; joueurs: Map<string, V3StageJoueur>; today: string; onStage: (s: V3Stage) => void; onAjouter?: () => void }) {
  const peutExporter = usePeut("stages", "exporter");
  const [vue, setVue] = useState<"liste" | "calendrier">("liste");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [statut, setStatut] = useState("");
  const list = stages.filter((s) =>
    (!cat || s.categorie === cat) && (!statut || s.statut === statut) &&
    (!q || `${s.intitule} ${s.responsableNom ?? ""} ${s.categorie ?? ""}`.toLowerCase().includes(q.toLowerCase()))
  );
  function exporter() {
    const lignes = [
      ["Intitulé", "Catégorie", "Sexe", "Type", "Début", "Fin", "Statut", "Journées", "Participants nominatifs", "Effectif non nominatif", "Présences confirmées", "Responsable", "Heures de stage", "Heures terrains", "Nuitées", "Coût hébergement (DH)", "Données estimées", "Source"],
      ...list.map((s) => [
        s.intitule, s.categorie ?? "", V3_STAGE_SEXES[s.sexe], V3_STAGE_TYPES[s.type], s.dateDebut, s.dateFin, V3_STAGE_STATUTS[s.statut],
        String(v3JoursStage(s)), String(s.participants.length), !s.participants.length && s.effectifAnnonce ? String(s.effectifAnnonce) : "",
        String(s.participants.filter((p) => p.statut === "present").length), s.responsableNom ?? "", String(h(v3MinutesStage(s))),
        String(h(s.minutesTerrains)), String(s.nuitees), s.coutHebergement != null ? String(s.coutHebergement) : "non renseigné", s.estime ? "oui" : "non", s.source ?? "",
      ]),
    ];
    const csv = "﻿" + lignes.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `stages-cne-${today}.csv`;
    a.click();
  }
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10 }}>
      {onAjouter ? (
        <button type="button" className="v3-btn v3-btn-primary" onClick={onAjouter}
          style={{ width: "100%", justifyContent: "center", fontSize: 15, fontWeight: 800, padding: "12px 14px" }}>
          ＋ Ajouter un stage
        </button>
      ) : null}
      <div style={{ display: "flex", gap: 6 }}>
        <input className="v3-input" style={{ flex: 1, minWidth: 0 }} placeholder="Rechercher un stage, un entraîneur…" value={q} onChange={(e) => setQ(e.target.value)} />
        {peutExporter ? <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={exporter}>Excel</button> : null}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 6 }}>
        <select className="v3-input" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Catégories</option>
          {V3_STAGE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className="v3-input" value={statut} onChange={(e) => setStatut(e.target.value)}>
          <option value="">Statuts</option>
          {Object.entries(V3_STAGE_STATUTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <div style={{ display: "flex", gap: 4, gridColumn: "1 / -1" }}>
          <button type="button" style={chip(vue === "liste")} onClick={() => setVue("liste")}>Liste</button>
          <button type="button" style={chip(vue === "calendrier")} onClick={() => setVue("calendrier")}>Calendrier</button>
        </div>
      </div>
      {vue === "liste" ? (
        <section style={{ ...card, padding: "2px 10px" }}>
          {list.length ? list.map((s) => <LigneStage key={s.id} s={s} onOpen={() => onStage(s)} />) : <p style={{ fontSize: 13, color: MUTED }}>Aucun stage.</p>}
          <p style={{ margin: "6px 0", fontSize: 11, color: MUTED }}>* effectif annoncé sans liste nominative · ⓘ données historiques en partie estimées</p>
        </section>
      ) : (
        <Calendrier stages={list} today={today} onOpen={onStage} />
      )}
    </div>
  );
}

function Calendrier({ stages, today, onOpen }: { stages: V3Stage[]; today: string; onOpen: (s: V3Stage) => void }) {
  const mois = v3Mois(stages);
  if (!mois.length) return <p style={{ fontSize: 13, color: MUTED }}>Aucun stage sur la période.</p>;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8 }}>
      {mois.map((m) => {
        const [y, mm] = m.split("-").map(Number) as [number, number];
        const nbJours = new Date(y, mm, 0).getDate();
        const decal = (new Date(y, mm - 1, 1).getDay() + 6) % 7;
        const duMois = stages.filter((s) => s.dateDebut.slice(0, 7) <= m && s.dateFin.slice(0, 7) >= m);
        return (
          <section key={m} style={card}>
            <p style={sectionTitre}>
              {new Date(`${m}-15T12:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" })} · {duMois.length} stage{duMois.length > 1 ? "s" : ""}
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 3 }}>
              {["L", "M", "M", "J", "V", "S", "D"].map((d, i) => <span key={i} style={{ fontSize: 10, color: MUTED, textAlign: "center" }}>{d}</span>)}
              {Array.from({ length: decal }, (_, i) => <span key={`v${i}`} />)}
              {Array.from({ length: nbJours }, (_, i) => {
                const d = `${m}-${String(i + 1).padStart(2, "0")}`;
                const ss = duMois.filter((s) => s.dateDebut <= d && s.dateFin >= d);
                return (
                  <button key={d} type="button" disabled={!ss.length} onClick={() => ss[0] && onOpen(ss[0])}
                    title={ss.map((s) => s.intitule).join("\n")}
                    style={{ aspectRatio: "1", border: d === today ? `1.5px solid ${ROUGE}` : 0, borderRadius: 6, fontSize: 11, fontWeight: ss.length ? 800 : 500,
                      background: ss.length ? (ss.length > 1 ? VERT : "#cfe6da") : "#f6f8f7", color: ss.length > 1 ? "#fff" : "#1f2937", padding: 0 }}>
                    {i + 1}
                  </button>
                );
              })}
            </div>
            <div style={{ marginTop: 6 }}>
              {duMois.map((s) => <LigneStage key={s.id} s={s} onOpen={() => onOpen(s)} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/* ---------------------------- Catégories ---------------------------- */
type MetriqueCat = "stages" | "heures" | "joueurs" | "participations";
function OngletCategories({ stages, joueurs, coachNoms, onStage }: { stages: V3Stage[]; joueurs: Map<string, V3StageJoueur>; coachNoms: Map<string, string>; onStage: (s: V3Stage) => void }) {
  const [met, setMet] = useState<MetriqueCat>("stages");
  const [detail, setDetail] = useState<V3CatStat | null>(null);
  const cats = v3StatsCategories(stages, joueurs);
  const val = (c: V3CatStat) => met === "stages" ? c.agg.stages.length : met === "heures" ? h(c.agg.minutesStage) : met === "joueurs" ? c.agg.joueurs.size : c.agg.participations + c.agg.nonNominatives;
  const tri = [...cats].sort((a, b) => val(b) - val(a));
  const top = (f: (c: V3CatStat) => number) => [...cats].sort((a, b) => f(b) - f(a))[0];
  const absentes = V3_STAGE_CATEGORIES.filter((c) => c !== "Autre" && !cats.some((x) => x.cat === c));
  const faibles = [...cats].sort((a, b) => a.agg.stages.length - b.agg.stages.length).slice(0, 2).map((c) => c.cat);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10 }}>
      {cats.length ? (
        <section style={{ ...card, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px,1fr))", gap: 8, fontSize: 12.5 }}>
          <p style={{ margin: 0 }}><span style={{ color: MUTED }}>Plus de stages</span><br /><strong>{top((c) => c.agg.stages.length)?.cat}</strong> · {top((c) => c.agg.stages.length)?.agg.stages.length}</p>
          <p style={{ margin: 0 }}><span style={{ color: MUTED }}>Plus gros volume horaire</span><br /><strong>{top((c) => c.agg.minutesStage)?.cat}</strong> · {h(top((c) => c.agg.minutesStage)?.agg.minutesStage ?? 0)} h</p>
          <p style={{ margin: 0 }}><span style={{ color: MUTED }}>Plus de joueurs identifiés</span><br /><strong>{top((c) => c.agg.joueurs.size)?.cat}</strong> · {top((c) => c.agg.joueurs.size)?.agg.joueurs.size}</p>
          <p style={{ margin: 0 }}><span style={{ color: MUTED }}>Moins représentées</span><br /><strong>{absentes.length ? `${absentes.join(", ")} (aucun stage)` : faibles.join(", ")}</strong></p>
        </section>
      ) : null}
      <section style={card}>
        <div style={{ display: "flex", gap: 4, overflowX: "auto", marginBottom: 10 }}>
          {([["stages", "Stages"], ["heures", "Heures"], ["joueurs", "Joueurs"], ["participations", "Participations"]] as [MetriqueCat, string][]).map(([k, l]) => (
            <button key={k} type="button" style={chip(met === k)} onClick={() => setMet(k)}>{l}</button>
          ))}
        </div>
        <HBars unite={met === "heures" ? " h" : ""} items={tri.map((c) => ({ k: c.cat, label: c.cat, v: val(c) }))} onClick={(k) => setDetail(cats.find((c) => c.cat === k) ?? null)} />
      </section>
      <section style={{ ...card, padding: "4px 10px", overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 520 }}>
          <thead><tr style={{ color: MUTED, textAlign: "right" }}>
            <th style={{ textAlign: "left", padding: "6px 0" }}>Cat.</th><th>Stages</th><th>Jours</th><th>H. stage</th><th>Partic.</th><th>Joueurs</th><th>Clubs</th><th>Encadr.</th><th>H. terrains</th>
          </tr></thead>
          <tbody>
            {tri.map((c) => (
              <tr key={c.cat} onClick={() => setDetail(c)} style={{ cursor: "pointer", borderTop: `1px solid ${LINE}`, textAlign: "right" }}>
                <td style={{ textAlign: "left", padding: "7px 0", fontWeight: 800 }}>{c.cat}</td>
                <td>{c.agg.stages.length}</td><td>{c.agg.jours}</td><td>{h(c.agg.minutesStage)}</td>
                <td>{c.agg.participations + c.agg.nonNominatives}{c.agg.nonNominatives ? "*" : ""}</td><td>{c.agg.joueurs.size}</td>
                <td>{c.agg.clubs.size || "—"}</td><td>{c.coachs.size}</td><td>{h(c.agg.minutesTerrains)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p style={{ margin: "6px 0", fontSize: 11, color: MUTED }}>* dont participations non nominatives (non comptées dans « Joueurs »).</p>
      </section>
      {detail ? (
        <Feuille titre={`Catégorie ${detail.cat}`} onClose={() => setDetail(null)}>
          <Mini items={[["Stages", String(detail.agg.stages.length)], ["Journées", String(detail.agg.jours)], ["Heures stage", `${h(detail.agg.minutesStage)} h`], ["Joueurs", String(detail.agg.joueurs.size)], ["Clubs", String(detail.agg.clubs.size || "—")], ["Encadrants", String(detail.coachs.size)]]} />
          <section><p style={sectionTitre}>Évolution</p><Colonnes data={v3Mois(detail.agg.stages).map((k) => ({ k, v: detail.parMois.get(k) ?? 0 }))} /></section>
          <section><p style={sectionTitre}>Stages</p>{detail.agg.stages.map((s) => <LigneStage key={s.id} s={s} onOpen={() => onStage(s)} />)}</section>
          <section><p style={sectionTitre}>Clubs</p>
            <HBars items={v3StatsClubs(detail.agg.stages, joueurs).clubs.sort((a, b) => b.joueurs.size - a.joueurs.size).map((c) => ({ k: c.cle, label: c.nom, v: c.joueurs.size }))} />
          </section>
          <section><p style={sectionTitre}>Encadrement</p>
            <p style={{ margin: 0, fontSize: 13 }}>{v3StatsCoachs(detail.agg.stages, coachNoms).map((c) => c.nom).join(", ") || "Non renseigné"}</p>
          </section>
          <section><p style={sectionTitre}>Joueurs identifiés ({detail.agg.joueurs.size})</p>
            <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6 }}>{[...detail.agg.joueurs].map((id) => nomJ(joueurs.get(id))).sort((a, b) => a.localeCompare(b, "fr")).join(" · ")}</p>
          </section>
        </Feuille>
      ) : null}
    </div>
  );
}

/* ------------------------------- Clubs ------------------------------- */
type TriClub = "joueurs" | "participations" | "stages" | "presences";
function OngletClubs({ stages, joueurs }: { stages: V3Stage[]; joueurs: Map<string, V3StageJoueur> }) {
  const [cat, setCat] = useState("");
  const [q, setQ] = useState("");
  const [tri, setTri] = useState<TriClub>("joueurs");
  const [detail, setDetail] = useState<V3ClubStat | null>(null);
  const { clubs, sansClub } = v3StatsClubs(stages, joueurs, cat);
  const v = (c: V3ClubStat) => tri === "joueurs" ? c.joueurs.size : tri === "participations" ? c.participations : tri === "stages" ? c.stages.size : c.presences;
  const list = clubs.filter((c) => !q || `${c.nom} ${c.cle}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => v(b) - v(a) || a.nom.localeCompare(b.nom));
  const catsDispo = [...new Set(stages.map((s) => s.categorie).filter(Boolean))] as string[];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr auto auto", gap: 6 }}>
        <input className="v3-input" style={{ minWidth: 0 }} placeholder="Club ou sigle…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="v3-input" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Toutes cat.</option>
          {catsDispo.sort().map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className="v3-input" value={tri} onChange={(e) => setTri(e.target.value as TriClub)}>
          <option value="joueurs">Joueurs</option><option value="participations">Participations</option><option value="stages">Stages</option><option value="presences">Présences</option>
        </select>
      </div>
      <section style={{ ...card, padding: "2px 10px" }}>
        {list.map((c, i) => (
          <button key={c.cle} type="button" style={row} onClick={() => setDetail(c)}>
            <span style={{ width: 20, fontSize: 12, color: MUTED, fontWeight: 700 }}>{i + 1}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontWeight: 800, fontSize: 13.5 }}>{c.nom}</span>
              <span style={{ display: "block", fontSize: 11.5, color: MUTED }}>
                {c.joueurs.size} joueur{c.joueurs.size > 1 ? "s" : ""} · {c.participations} particip. · {c.stages.size} stage{c.stages.size > 1 ? "s" : ""}{c.presences ? ` · ${c.presences} présences` : ""} · {c.garcons}G/{c.filles}F
              </span>
            </span>
            <span style={{ fontSize: 15, fontWeight: 800, color: VERT }}>{v(c)}</span>
          </button>
        ))}
        {!list.length ? <p style={{ fontSize: 13, color: MUTED }}>Aucun club renseigné sur la période.</p> : null}
        <p style={{ margin: "6px 0", fontSize: 11, color: MUTED }}>
          Représentation des clubs dans les stages fédéraux — pas un indicateur de qualité.{sansClub ? ` ${sansClub} joueur(s) sans club renseigné.` : ""}
        </p>
      </section>
      {detail ? (
        <Feuille titre={detail.nom} onClose={() => setDetail(null)}>
          <Mini items={[["Joueurs", String(detail.joueurs.size)], ["Participations", String(detail.participations)], ["Stages", String(detail.stages.size)], ["Présences", detail.presences ? String(detail.presences) : "—"], ["Dernière", fmtDate(detail.dernier)]]} />
          <section><p style={sectionTitre}>Catégories représentées</p>
            <HBars items={[...detail.categories.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ k, label: k, v: n }))} />
          </section>
          <section><p style={sectionTitre}>Évolution de la participation</p><Colonnes data={[...detail.parMois.keys()].sort().map((k) => ({ k, v: detail.parMois.get(k) ?? 0 }))} /></section>
          <section><p style={sectionTitre}>Joueurs</p>
            {[...detail.joueurs.entries()].sort((a, b) => b[1] - a[1]).map(([id, n]) => {
              const j = joueurs.get(id);
              const hist = stages.filter((s) => s.participants.some((p) => p.joueurId === id));
              return (
                <details key={id} style={{ borderBottom: `1px solid ${LINE}`, padding: "6px 0" }}>
                  <summary style={{ cursor: "pointer", fontSize: 13, display: "flex", justifyContent: "space-between" }}>
                    <span><strong>{nomJ(j)}</strong> <span style={{ color: MUTED }}>{j?.categorie ?? ""}</span></span><span>{n} stage{n > 1 ? "s" : ""}</span>
                  </summary>
                  <ul style={{ margin: "4px 0 0", paddingLeft: 18, fontSize: 12.5 }}>{hist.map((s) => <li key={s.id}>{s.intitule} — {v3PeriodeStage(s)}</li>)}</ul>
                </details>
              );
            })}
          </section>
        </Feuille>
      ) : null}
    </div>
  );
}

/* ---------------------------- Entraîneurs ---------------------------- */
type TriCoach = "stages" | "jours" | "heures";
function OngletCoachs({ stages, coachNoms, joueurs, onStage }: { stages: V3Stage[]; coachNoms: Map<string, string>; joueurs: Map<string, V3StageJoueur>; onStage: (s: V3Stage) => void }) {
  const [role, setRole] = useState<"" | V3StaffRole>("");
  const [tri, setTri] = useState<TriCoach>("stages");
  const [detail, setDetail] = useState<V3CoachStat | null>(null);
  const all = v3StatsCoachs(stages, coachNoms);
  const v = (c: V3CoachStat) => tri === "stages" ? c.stages.length : tri === "jours" ? c.jours : h(c.minutes ?? 0);
  const list = all.filter((c) => !role || c.roles.has(role)).sort((a, b) => v(b) - v(a) || a.nom.localeCompare(b.nom));
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10 }}>
      <div style={{ display: "flex", gap: 6, overflowX: "auto" }}>
        <button type="button" style={chip(!role)} onClick={() => setRole("")}>Tous</button>
        {(Object.keys(V3_STAFF_ROLES) as V3StaffRole[]).map((r) => (
          <button key={r} type="button" style={chip(role === r)} onClick={() => setRole(r)}>{V3_STAFF_ROLES[r]}</button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12.5, color: MUTED }}>
        Classer par
        {([["stages", "Stages"], ["jours", "Journées"], ["heures", "Heures"]] as [TriCoach, string][]).map(([k, l]) => (
          <button key={k} type="button" style={chip(tri === k)} onClick={() => setTri(k)}>{l}</button>
        ))}
      </div>
      <section style={{ ...card, padding: "2px 10px" }}>
        {list.map((c) => (
          <button key={c.cle} type="button" style={row} onClick={() => setDetail(c)}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontWeight: 800, fontSize: 13.5 }}>{c.nom}</span>
              <span style={{ display: "block", fontSize: 11.5, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {[...c.roles].map((r) => V3_STAFF_ROLES[r]).join(", ")} · {[...c.categories].sort().join(", ") || "—"}
              </span>
            </span>
            <span style={{ textAlign: "right", fontSize: 12 }}>
              <strong style={{ fontSize: 14, color: VERT }}>{c.stages.length}</strong> st. · {c.jours} j<br />
              <span style={{ color: MUTED }}>{c.minutes != null ? `${h(c.minutes)} h` : "h non renseignées"}</span>
            </span>
          </button>
        ))}
        {!list.length ? <p style={{ fontSize: 13, color: MUTED }}>Aucun encadrant sur la période.</p> : null}
        <p style={{ margin: "6px 0", fontSize: 11, color: MUTED }}>Heures = séances où l'encadrant est affecté (créneaux simultanés comptés une fois), pas la durée totale du stage.</p>
      </section>
      {detail ? (
        <Feuille titre={detail.nom} onClose={() => setDetail(null)}>
          <Mini items={[["Stages", String(detail.stages.length)], ["Journées", String(detail.jours)], ["Heures", detail.minutes != null ? `${h(detail.minutes)} h` : "—"], ["Joueurs", String(detail.joueurs.size)], ["Particip.", String(detail.participations)], ["Dernière", fmtDate(detail.dernier)]]} />
          <p style={{ margin: 0, fontSize: 13 }}>{[...detail.roles].map((r) => V3_STAFF_ROLES[r]).join(", ")} · Catégories : {[...detail.categories].sort().join(", ") || "—"}</p>
          <section><p style={sectionTitre}>Volume mensuel (stages)</p><Colonnes data={[...detail.parMois.keys()].sort().map((k) => ({ k, v: detail.parMois.get(k) ?? 0 }))} /></section>
          <section><p style={sectionTitre}>Historique et calendrier d'intervention</p>{[...detail.stages].sort((a, b) => b.dateDebut.localeCompare(a.dateDebut)).map((s) => <LigneStage key={s.id} s={s} onOpen={() => onStage(s)} />)}</section>
          <section><p style={sectionTitre}>Joueurs concernés ({detail.joueurs.size})</p>
            <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6 }}>{[...detail.joueurs].map((id) => nomJ(joueurs.get(id))).sort((a, b) => a.localeCompare(b, "fr")).join(" · ")}</p>
          </section>
        </Feuille>
      ) : null}
    </div>
  );
}

/* ---------------------------- Participants ---------------------------- */
type Segment = "occasionnels" | "tous" | "reguliers" | "nouveaux" | "inactifs";
function OngletParticipants({ stages, allStages, joueurs, today, onStage }: { stages: V3Stage[]; allStages: V3Stage[]; joueurs: Map<string, V3StageJoueur>; today: string; onStage: (s: V3Stage) => void }) {
  const [seg, setSeg] = useState<Segment>("occasionnels");
  const [club, setClub] = useState("");
  const [cat, setCat] = useState("");
  const [sexe, setSexe] = useState("");
  const [min, setMin] = useState(1);
  const [detail, setDetail] = useState<string | null>(null);
  const valides = (l: V3Stage[]) => l.filter((s) => s.statut !== "annule" && s.statut !== "reporte");
  const parJoueur = new Map<string, V3Stage[]>();
  for (const s of valides(stages)) for (const p of s.participants) parJoueur.set(p.joueurId, [...(parJoueur.get(p.joueurId) ?? []), s]);
  const histoTotal = (id: string) => valides(allStages).filter((s) => s.participants.some((p) => p.joueurId === id)).sort((a, b) => a.dateDebut.localeCompare(b.dateDebut));
  const limite = new Date(`${today}T12:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() - 120);
  const lim = limite.toISOString().slice(0, 10);
  const premierPeriode = [...parJoueur.values()].flat().map((s) => s.dateDebut).sort()[0] ?? today;
  const lignes = [...parJoueur.entries()].map(([id, l]) => {
    const tout = histoTotal(id);
    return { j: joueurs.get(id), id, nb: l.length, dernier: l.map((s) => s.dateDebut).sort().pop() ?? "", premierTotal: tout[0]?.dateDebut ?? "", dernierTotal: tout[tout.length - 1]?.dateDebut ?? "" };
  }).filter((x) => x.j);
  const clubs = [...new Set(lignes.map((x) => x.j!.club?.trim()).filter(Boolean))].sort() as string[];
  const list = lignes.filter((x) => {
    const j = x.j!;
    if (seg === "occasionnels" && j.permanent) return false;
    if (seg === "reguliers" && x.nb < 2) return false;
    if (seg === "nouveaux" && x.premierTotal < premierPeriode) return false;
    if (seg === "inactifs" && x.dernierTotal >= lim) return false;
    if (club && v3CleClub(j.club) !== v3CleClub(club)) return false;
    if (cat && j.categorie !== cat) return false;
    if (sexe && !(j.sexe ?? "").toUpperCase().startsWith(sexe)) return false;
    return x.nb >= min;
  }).sort((a, b) => b.nb - a.nb || a.j!.nom.localeCompare(b.j!.nom, "fr"));
  const jd = detail ? joueurs.get(detail) : undefined;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10 }}>
      <div style={{ display: "flex", gap: 6, overflowX: "auto" }}>
        {([["occasionnels", "Occasionnels"], ["tous", "Tous"], ["reguliers", "Réguliers (2+)"], ["nouveaux", "Nouveaux"], ["inactifs", "Sans stage depuis 4 mois"]] as [Segment, string][]).map(([k, l]) => (
          <button key={k} type="button" style={chip(seg === k)} onClick={() => setSeg(k)}>{l}</button>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0,1fr))", gap: 6 }}>
        <select className="v3-input" value={club} onChange={(e) => setClub(e.target.value)}><option value="">Club</option>{clubs.map((c) => <option key={c} value={c}>{c}</option>)}</select>
        <select className="v3-input" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Cat.</option>{V3_STAGE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select>
        <select className="v3-input" value={sexe} onChange={(e) => setSexe(e.target.value)}><option value="">Sexe</option><option value="M">Garçons</option><option value="F">Filles</option></select>
        <select className="v3-input" value={min} onChange={(e) => setMin(Number(e.target.value))}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}+ stages</option>)}</select>
      </div>
      <section style={{ ...card, padding: "2px 10px" }}>
        {list.map((x) => (
          <button key={x.id} type="button" style={row} onClick={() => setDetail(x.id)}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontWeight: 700, fontSize: 13.5 }}>{nomJ(x.j)}{x.j!.permanent ? <span style={{ ...badge("#eef4f1", VERT), marginLeft: 6 }}>CNE</span> : null}</span>
              <span style={{ display: "block", fontSize: 11.5, color: MUTED }}>{[x.j!.club, x.j!.categorie].filter(Boolean).join(" · ") || "Club non renseigné"} · dernier : {fmtDate(x.dernier)}</span>
            </span>
            <span style={{ fontSize: 15, fontWeight: 800, color: VERT }}>{x.nb}</span>
          </button>
        ))}
        {!list.length ? <p style={{ fontSize: 13, color: MUTED }}>Aucun joueur pour ces filtres.</p> : null}
        <p style={{ margin: "6px 0", fontSize: 11, color: MUTED }}>{list.length} joueur(s) · fréquence de convocation, pas classement sportif.</p>
      </section>
      {detail && jd ? (
        <Feuille titre={nomJ(jd)} onClose={() => setDetail(null)}>
          <p style={{ margin: 0, fontSize: 13, color: MUTED }}>{[jd.club, jd.categorie, jd.sexe, jd.naissance?.slice(0, 4)].filter(Boolean).join(" · ")} · {jd.permanent ? "Effectif permanent CNE" : "Participant occasionnel"}</p>
          <section><p style={sectionTitre}>Parcours en stages nationaux</p>
            {histoTotal(detail).reverse().map((s) => {
              const p = s.participants.find((x) => x.joueurId === detail);
              return (
                <button key={s.id} type="button" style={row} onClick={() => onStage(s)}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 13, fontWeight: 700 }}>{s.intitule}</span>
                    <span style={{ display: "block", fontSize: 11.5, color: MUTED }}>{v3PeriodeStage(s)} · {s.staff.map((x) => x.nom).join(", ") || "encadrement non renseigné"}</span>
                  </span>
                  <span style={badge("#f3f4f6", "#374151")}>{p ? V3_PART_STATUTS[p.statut] : ""}</span>
                </button>
              );
            })}
          </section>
        </Feuille>
      ) : null}
    </div>
  );
}

/* ------------------------------ Rapports ------------------------------ */
function Rapports({ stages, periodeLabel, joueurs, coachNoms, onClose }: { stages: V3Stage[]; periodeLabel: string; joueurs: Map<string, V3StageJoueur>; coachNoms: Map<string, string>; onClose: () => void }) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  function ouvrir(type: "bilan" | "categorie" | "club" | "entraineur" | "dg") {
    const agg = v3Agreger(stages, joueurs);
    const valides = stages.filter((s) => s.statut !== "annule" && s.statut !== "reporte").sort((a, b) => a.dateDebut.localeCompare(b.dateDebut));
    const table = (head: string[], rows: (string | number)[][]) =>
      `<table><thead><tr>${head.map((x) => `<th>${esc(x)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(String(c))}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    const kpis = `<div class="kpis">${[["Stages effectués", agg.realises], ["Participations", `${agg.participations + agg.nonNominatives}${agg.nonNominatives ? ` (dont ${agg.nonNominatives} non nominatives)` : ""}`], ["Joueurs identifiés", agg.joueurs.size], ["Heures de stage", `${h(agg.minutesStage)} h`], ["Journées", agg.jours], ["Clubs renseignés", agg.clubs.size], ["Heures terrains", `${h(agg.minutesTerrains)} h`], ["Nuitées", valides.reduce((n, s) => n + s.nuitees, 0)]].map(([l, v]) => `<div><span>${l}</span><b>${esc(String(v))}</b></div>`).join("")}</div>`;
    const cats = v3StatsCategories(stages, joueurs).sort((a, b) => b.agg.stages.length - a.agg.stages.length);
    const tCats = table(["Catégorie", "Stages", "Journées", "Heures stage", "Participations", "Joueurs", "Clubs", "Heures terrains"], cats.map((c) => [c.cat, c.agg.stages.length, c.agg.jours, h(c.agg.minutesStage), c.agg.participations + c.agg.nonNominatives, c.agg.joueurs.size, c.agg.clubs.size || "—", h(c.agg.minutesTerrains)]));
    const { clubs } = v3StatsClubs(stages, joueurs);
    const tClubs = table(["Club", "Joueurs", "Participations", "Stages", "Présences", "G/F", "Dernière"], clubs.sort((a, b) => b.joueurs.size - a.joueurs.size).map((c) => [c.nom, c.joueurs.size, c.participations, c.stages.size, c.presences || "—", `${c.garcons}/${c.filles}`, fmtDate(c.dernier)]));
    const tCoachs = table(["Encadrant", "Rôle", "Stages", "Journées", "Heures", "Catégories", "Dernière"], v3StatsCoachs(stages, coachNoms).sort((a, b) => b.stages.length - a.stages.length).map((c) => [c.nom, [...c.roles].map((r) => V3_STAFF_ROLES[r]).join(", "), c.stages.length, c.jours, c.minutes != null ? h(c.minutes) : "—", [...c.categories].sort().join(", "), fmtDate(c.dernier)]));
    const tStages = table(["Stage", "Dates", "Catégorie", "Participants", "Responsable", "Statut"], valides.map((s) => [s.intitule + (s.estime ? " *" : ""), v3PeriodeStage(s), s.categorie ?? "", s.participants.length || (s.effectifAnnonce ? `${s.effectifAnnonce} (annoncés)` : "—"), s.responsableNom ?? "", V3_STAGE_STATUTS[s.statut]]));
    const logist = `<p>Nuitées liées : <b>${valides.reduce((n, s) => n + s.nuitees, 0)}</b> · Coût d'hébergement connu : <b>${(() => { const c = valides.filter((s) => s.coutHebergement != null); return c.length ? `${c.reduce((n, s) => n + (s.coutHebergement ?? 0), 0).toLocaleString("fr-FR")} DH (${c.length} stage(s))` : "non renseigné"; })()}</b> · Repas : non renseignés.</p>`;
    const titres = { bilan: "Bilan d'activité des stages nationaux", categorie: "Rapport par catégorie", club: "Rapport par club", entraineur: "Rapport par encadrant", dg: "Synthèse Directeur Général" };
    const corps =
      type === "dg" ? `${kpis}<h2>Activité par catégorie</h2>${tCats}<h2>Top clubs</h2>${table(["Club", "Joueurs", "Participations"], clubs.slice(0, 5).map((c) => [c.nom, c.joueurs.size, c.participations]))}`
      : type === "categorie" ? `${kpis}<h2>Activité par catégorie</h2>${tCats}`
      : type === "club" ? `${kpis}<h2>Représentation des clubs</h2>${tClubs}<p class="note">Indicateur de représentation dans les stages fédéraux, pas un indicateur de qualité.</p>`
      : type === "entraineur" ? `${kpis}<h2>Encadrement</h2>${tCoachs}<p class="note">Heures = séances où l'encadrant est affecté.</p>`
      : `${kpis}<h2>Stages réalisés</h2>${tStages}<h2>Statistiques par catégorie</h2>${tCats}<h2>Clubs représentés</h2>${tClubs}<h2>Encadrement</h2>${tCoachs}<h2>Hébergement et restauration</h2>${logist}`;
    const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${titres[type]} – ${esc(periodeLabel)}</title><style>
      @page{size:A4;margin:14mm} body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111827;margin:0;font-size:11.5px}
      header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:4px solid #006233;padding-bottom:8px;margin-bottom:12px}
      header .b{height:6px;background:linear-gradient(90deg,#C1272D 50%,#006233 50%);width:90px;margin-bottom:6px}
      h1{font-size:18px;margin:0;color:#006233} h2{font-size:13px;color:#006233;margin:16px 0 6px;text-transform:uppercase;letter-spacing:.04em}
      .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}.kpis div{border:1px solid #e5e7eb;border-radius:8px;padding:6px 8px}.kpis span{display:block;color:#6b7280;font-size:10px}.kpis b{font-size:15px}
      table{width:100%;border-collapse:collapse}th{background:#f1f5f3;text-align:left;font-size:10.5px;padding:5px}td{border-bottom:1px solid #eef0ef;padding:4px 5px}
      .note,footer{color:#6b7280;font-size:10px} footer{margin-top:14px;border-top:1px solid #e5e7eb;padding-top:6px}
    </style></head><body><header><div><div class="b"></div><h1>${titres[type]}</h1><div>Centre National de Tennis – FRMT · ${esc(periodeLabel)}</div></div><div style="text-align:right;font-size:10px;color:#6b7280">Édité le ${new Date().toLocaleDateString("fr-FR")}</div></header>
    ${corps}<footer>* Données historiques en partie estimées (horaires, terrains, affectation des encadrants). Participants = convocations sauf mention « Présent ». Les données manquantes ne sont pas comptées à zéro.</footer>
    <script>setTimeout(function(){window.print()},300)</script></body></html>`;
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.open();
    w.document.write(html);
    w.document.close();
  }
  return (
    <Feuille titre="Rapports pour la direction" onClose={onClose}>
      <p style={{ margin: 0, fontSize: 13, color: MUTED }}>Période : <strong style={{ color: "#111827" }}>{maj(periodeLabel)}</strong>. Le rapport s'ouvre prêt à imprimer : choisissez « Enregistrer en PDF ». Pour un bilan hebdomadaire, mensuel, semestriel ou annuel, choisissez d'abord la période.</p>
      {([["bilan", "Bilan complet de la période"], ["dg", "Synthèse une page — Directeur Général"], ["categorie", "Rapport par catégorie"], ["club", "Rapport par club"], ["entraineur", "Rapport par encadrant"]] as const).map(([k, l]) => (
        <button key={k} type="button" className="v3-btn v3-btn-ghost" style={{ justifyContent: "flex-start" }} onClick={() => ouvrir(k)}>{l}</button>
      ))}
    </Feuille>
  );
}

/* ------------------------- Fiche et formulaire ------------------------- */
function Ligne({ l, v }: { l: string; v: React.ReactNode }) {
  if (v == null || v === "") return null;
  return (
    <p style={{ margin: 0, fontSize: 13 }}>
      <span style={{ color: "var(--v3-muted, #6b7280)" }}>{l} : </span>
      {v}
    </p>
  );
}

function FicheStage({ s, joueurs, onClose, onEdit, onChanged, onPlanifier }: {
  s: V3Stage; joueurs: Map<string, V3StageJoueur>; onClose: () => void; onEdit: () => void; onChanged: () => void; onPlanifier: () => void;
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const peutModifier = usePeut("stages", "modifier");
  const peutSupprimer = usePeut("stages", "supprimer");
  const parts = [...s.participants].sort((a, b) => nomJ(joueurs.get(a.joueurId)).localeCompare(nomJ(joueurs.get(b.joueurId)), "fr"));
  return (
    <div className="v3-panel-backdrop" onClick={onClose}>
      <div className="v3-sheet" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12, maxHeight: "90vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
          <p className="v3-h1" style={{ margin: 0 }}>{s.intitule}</p>
          <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={onClose}>Fermer</button>
        </div>
        {s.estime ? (
          <p style={{ margin: 0, fontSize: 12, background: "#fef9c3", color: "#854d0e", borderRadius: 10, padding: "6px 10px" }}>
            Données historiques en partie estimées (horaires, terrains). Participants = convocations, présence individuelle non confirmée.
          </p>
        ) : null}

        <section style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 3 }}>
          <strong>Informations générales</strong>
          <Ligne l="Dates" v={`${v3PeriodeStage(s)} (${v3JoursStage(s)} jour${v3JoursStage(s) > 1 ? "s" : ""})`} />
          <Ligne l="Catégorie" v={[s.categorie, V3_STAGE_SEXES[s.sexe]].filter(Boolean).join(" · ")} />
          <Ligne l="Type" v={V3_STAGE_TYPES[s.type]} />
          <Ligne l="Statut" v={V3_STAGE_STATUTS[s.statut]} />
          <Ligne l="Lieu" v={s.lieu} />
          <Ligne l="Objectif" v={s.objectif} />
          <Ligne l="Responsable" v={s.responsableNom} />
          <Ligne l="Source" v={s.source} />
        </section>

        <section style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 6 }}>
          <strong>Participants ({s.participants.length || (s.effectifAnnonce ? `${s.effectifAnnonce} annoncés, noms non communiqués` : 0)})</strong>
          {parts.map((p) => {
            const j = joueurs.get(p.joueurId);
            return (
              <div key={p.joueurId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 13, borderBottom: "1px solid #f3f4f6", paddingBottom: 4 }}>
                <span>
                  <strong>{nomJ(j)}</strong>{" "}
                  <span style={{ color: "var(--v3-muted)" }}>{[j?.club, j?.categorie, j?.sexe].filter(Boolean).join(" · ")}</span>
                </span>
                <select
                  className="v3-input"
                  style={{ width: 120, minHeight: 32, padding: "2px 6px", fontSize: 13 }}
                  value={p.statut}
                  disabled={pending || !peutModifier}
                  onChange={(e) =>
                    start(async () => {
                      const r = await statutParticipationAction(s.id, p.joueurId, e.target.value as V3PartStatut);
                      setMsg(r.ok ? null : r.error);
                      onChanged();
                    })
                  }
                >
                  {Object.entries(V3_PART_STATUTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
            );
          })}
        </section>

        <section style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 3 }}>
          <strong>Staff</strong>
          {s.staff.length
            ? s.staff.map((x, i) => <Ligne key={i} l={V3_STAFF_ROLES[x.role]} v={x.nom} />)
            : <p style={{ margin: 0, fontSize: 13, color: "var(--v3-muted)" }}>Non renseigné</p>}
        </section>

        <section style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 3 }}>
          <strong>Logistique</strong>
          <Ligne l="Terrains" v={s.seances ? `${s.seances} séance(s) au Programme · ${Math.round((s.minutesTerrains / 60) * 10) / 10} h d'occupation` : "Aucune séance liée"} />
          <Ligne l="Hébergement" v={s.sejours ? `${s.hebergesPersonnes} personne(s) · ${s.chambres} chambre(s) · ${s.nuitees} nuitées · ${v3FormatDH(s.coutHebergement)}` : s.hebergement ?? "Aucun hébergement enregistré"} />
          <Ligne l="Restauration" v={s.restauration ?? "Non renseignée"} />
          <Ligne l="Transport" v={s.transport} />
          <Ligne l="Matériel" v={s.materiel} />
          <Ligne l="Autres besoins" v={s.autresBesoins} />
          <Ligne
            l="Coût total connu"
            v={s.coutHebergement != null
              ? `${v3FormatDH(s.coutHebergement)} (hébergement)${s.participants.length ? ` · ${Math.round(s.coutHebergement / s.participants.length).toLocaleString("fr-FR")} DH / participant` : ""}`
              : "Non renseigné"}
          />
        </section>

        <section style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 3 }}>
          <strong>Documents</strong>
          <p style={{ margin: 0, fontSize: 13, color: "var(--v3-muted)" }}>Lettre FRMT, convocations, programme, rapport, photos : ajout de pièces jointes prévu en phase 2.</p>
          <Ligne l="Notes" v={s.notes} />
        </section>

        {msg ? <p style={{ color: "#b91c1c", margin: 0 }}>{msg}</p> : null}
        <div style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
          {peutSupprimer ? <button
            type="button"
            className="v3-btn v3-btn-ghost v3-btn-compact"
            style={{ color: "#b91c1c" }}
            disabled={pending}
            onClick={() => {
              if (!window.confirm("Supprimer ce stage ? Les séances et séjours liés sont conservés.")) return;
              start(async () => {
                const r = await supprimerStageAction(s.id);
                if (!r.ok) setMsg(r.error);
                else { onClose(); onChanged(); }
              });
            }}
          >
            Supprimer
          </button> : <span />}
          {peutModifier ? <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={onEdit}>Modifier</button> : null}
        </div>
        {peutModifier && s.statut !== "annule" ? (
          <button type="button" className="v3-btn v3-btn-ghost" onClick={onPlanifier}>🗓️ Planification des séances et terrains</button>
        ) : null}
      </div>
    </div>
  );
}

function FormStage({ initial, load, onClose, onSaved }: {
  initial: V3Stage | null; load: V3StagesLoad; onClose: () => void; onSaved: (id?: string, nouveau?: boolean) => void;
}) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [f, setF] = useState<V3StageInput>({
    id: initial?.id ?? null,
    intitule: initial?.intitule ?? "",
    categorie: initial?.categorie ?? "",
    sexe: initial?.sexe ?? "mixte",
    type: initial?.type ?? "perfectionnement",
    dateDebut: initial?.dateDebut ?? "",
    dateFin: initial?.dateFin ?? "",
    lieu: initial?.lieu ?? "CNE – Club de l'Agriculture FOS Agri, Rabat",
    objectif: initial?.objectif ?? "",
    responsableId: initial?.responsableId ?? "",
    statut: initial?.statut ?? "programme",
    effectifAnnonce: initial?.effectifAnnonce ?? null,
    hebergement: initial?.hebergement ?? "",
    restauration: initial?.restauration ?? "",
    transport: initial?.transport ?? "",
    materiel: initial?.materiel ?? "",
    autresBesoins: initial?.autresBesoins ?? "",
    notes: initial?.notes ?? "",
    participantIds: initial?.participants.map((p) => p.joueurId) ?? [],
    staff: initial?.staff.filter((s) => s.entraineurId).map((s) => ({ entraineurId: s.entraineurId!, role: s.role })) ?? [],
  });
  const [recherche, setRecherche] = useState("");
  const set = <K extends keyof V3StageInput>(k: K, v: V3StageInput[K]) => setF((x) => ({ ...x, [k]: v }));
  const anciens = new Set(load.stages.flatMap((s) => s.participants.map((p) => p.joueurId)));
  const candidats = load.joueurs
    .filter((j) => !f.participantIds.includes(j.id))
    .filter((j) => (recherche ? `${j.prenom} ${j.nom} ${j.club ?? ""}`.toLowerCase().includes(recherche.toLowerCase()) : anciens.has(j.id) && (!f.categorie || j.categorie === f.categorie)))
    .slice(0, 30);
  const byId = new Map(load.joueurs.map((j) => [j.id, j]));

  return (
    <div className="v3-panel-backdrop" onClick={onClose}>
      <div className="v3-sheet" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10, maxHeight: "90vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <p className="v3-h1" style={{ margin: 0 }}>{initial ? "Modifier le stage" : "Nouveau stage"}</p>
          <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={onClose}>Fermer</button>
        </div>
        <label className="v3-label">Intitulé<input className="v3-input" value={f.intitule} onChange={(e) => set("intitule", e.target.value)} placeholder="Stage national U12 garçons" /></label>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 8 }}>
          <label className="v3-label">Catégorie
            <select className="v3-input" value={f.categorie ?? ""} onChange={(e) => set("categorie", e.target.value)}>
              <option value="">—</option>
              {V3_STAGE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="v3-label">Garçons / filles
            <select className="v3-input" value={f.sexe} onChange={(e) => set("sexe", e.target.value as V3StageInput["sexe"])}>
              {Object.entries(V3_STAGE_SEXES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="v3-label">Type
            <select className="v3-input" value={f.type} onChange={(e) => set("type", e.target.value as V3StageInput["type"])}>
              {Object.entries(V3_STAGE_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="v3-label">Statut
            <select className="v3-input" value={f.statut} onChange={(e) => set("statut", e.target.value as V3StageInput["statut"])}>
              {Object.entries(V3_STAGE_STATUTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="v3-label">Début<input type="date" className="v3-input" value={f.dateDebut} onChange={(e) => { set("dateDebut", e.target.value); if (!f.dateFin) set("dateFin", e.target.value); }} /></label>
          <label className="v3-label">Fin<input type="date" className="v3-input" value={f.dateFin} onChange={(e) => set("dateFin", e.target.value)} /></label>
        </div>
        <label className="v3-label">Responsable
          <select className="v3-input" value={f.responsableId ?? ""} onChange={(e) => set("responsableId", e.target.value)}>
            <option value="">—</option>
            {load.coachs.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select>
        </label>
        <label className="v3-label">Objectif sportif<input className="v3-input" value={f.objectif ?? ""} onChange={(e) => set("objectif", e.target.value)} /></label>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 6 }}>
          <p className="v3-label" style={{ margin: 0 }}>Participants ({f.participantIds.length})</p>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {f.participantIds.map((id) => (
              <button key={id} type="button" style={chip(true)} onClick={() => set("participantIds", f.participantIds.filter((x) => x !== id))}>
                {nomJ(byId.get(id))} ✕
              </button>
            ))}
          </div>
          <input className="v3-input" placeholder="Rechercher un joueur (anciens participants proposés)…" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {candidats.map((j) => (
              <button key={j.id} type="button" style={chip(false)} onClick={() => set("participantIds", [...f.participantIds, j.id])}>
                + {nomJ(j)}{j.club ? ` · ${j.club}` : ""}{j.permanent ? "" : " (stage)"}
              </button>
            ))}
          </div>
          <label className="v3-label">Effectif annoncé (si noms non connus)
            <input type="number" min={0} className="v3-input" value={f.effectifAnnonce ?? ""} onChange={(e) => set("effectifAnnonce", e.target.value === "" ? null : Number(e.target.value))} />
          </label>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 6 }}>
          <p className="v3-label" style={{ margin: 0 }}>Staff</p>
          {f.staff.map((s, i) => (
            <div key={i} style={{ display: "flex", gap: 6 }}>
              <select className="v3-input" value={s.entraineurId} onChange={(e) => set("staff", f.staff.map((x, k) => (k === i ? { ...x, entraineurId: e.target.value } : x)))}>
                {load.coachs.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </select>
              <select className="v3-input" value={s.role} onChange={(e) => set("staff", f.staff.map((x, k) => (k === i ? { ...x, role: e.target.value as V3StaffRole } : x)))}>
                {Object.entries(V3_STAFF_ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => set("staff", f.staff.filter((_, k) => k !== i))}>✕</button>
            </div>
          ))}
          <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" disabled={!load.coachs.length} onClick={() => set("staff", [...f.staff, { entraineurId: load.coachs[0]!.id, role: "entraineur" }])}>
            + Ajouter un encadrant
          </button>
        </div>

        <details>
          <summary className="v3-label" style={{ cursor: "pointer" }}>Logistique et notes (facultatif)</summary>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8, marginTop: 8 }}>
            <label className="v3-label">Lieu<input className="v3-input" value={f.lieu ?? ""} onChange={(e) => set("lieu", e.target.value)} /></label>
            <label className="v3-label">Hébergement (besoin)<input className="v3-input" value={f.hebergement ?? ""} onChange={(e) => set("hebergement", e.target.value)} /></label>
            <label className="v3-label">Restauration<input className="v3-input" value={f.restauration ?? ""} onChange={(e) => set("restauration", e.target.value)} /></label>
            <label className="v3-label">Transport<input className="v3-input" value={f.transport ?? ""} onChange={(e) => set("transport", e.target.value)} /></label>
            <label className="v3-label">Matériel<input className="v3-input" value={f.materiel ?? ""} onChange={(e) => set("materiel", e.target.value)} /></label>
            <label className="v3-label">Autres besoins<input className="v3-input" value={f.autresBesoins ?? ""} onChange={(e) => set("autresBesoins", e.target.value)} /></label>
            <label className="v3-label">Notes<textarea className="v3-input" rows={3} value={f.notes ?? ""} onChange={(e) => set("notes", e.target.value)} /></label>
          </div>
        </details>
        <section style={{ border: "1.5px solid #e8b84a", background: "#fffaf0", borderRadius: 12, padding: 10, display: "grid", gap: 6 }}>
          <p style={{ margin: 0, fontWeight: 800, fontSize: 14 }}>🗓️ Planification et besoins en terrains</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, fontSize: 12 }}>
            <div style={{ background: "#fff", borderRadius: 8, padding: "6px 8px" }}><span style={{ color: "var(--v3-muted)" }}>Joueurs</span><br /><strong style={{ fontSize: 16 }}>{f.participantIds.length}</strong></div>
            <div style={{ background: "#fff", borderRadius: 8, padding: "6px 8px" }}><span style={{ color: "var(--v3-muted)" }}>Entraîneurs</span><br /><strong style={{ fontSize: 16 }}>{new Set(f.staff.map((x) => x.entraineurId)).size}</strong></div>
            <div style={{ background: "#fff", borderRadius: 8, padding: "6px 8px" }}><span style={{ color: "var(--v3-muted)" }}>Terrains (4 j./terrain)</span><br /><strong style={{ fontSize: 16 }}>{Math.ceil(f.participantIds.length / 4)}</strong></div>
          </div>
          <p style={{ margin: 0, fontSize: 12, color: "var(--v3-muted)" }}>
            Étape suivante : horaires de chaque journée, terrains disponibles (vert / orange / rouge / gris) et entraîneurs. Les séances s'ajoutent alors automatiquement au Programme du jour et réservent les terrains.
          </p>
        </section>
        {err ? <p style={{ color: "#b91c1c", margin: 0 }}>{err}</p> : null}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr", gap: 8 }}>
          {(["simple", "planifier"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              className={`v3-btn ${mode === "planifier" ? "v3-btn-primary" : "v3-btn-ghost"}`}
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await saveStageAction({ ...f, responsableId: f.responsableId || null });
                  if (!r.ok) setErr(r.error);
                  else {
                    if (r.avertissement) window.alert(r.avertissement);
                    onSaved(r.id, mode === "planifier");
                  }
                })
              }
            >
              {pending ? "Enregistrement…" : mode === "planifier" ? "Enregistrer et planifier →" : "Enregistrer"}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
