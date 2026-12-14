"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveStageAction, statutParticipationAction, supprimerStageAction, type V3StageInput } from "@/v3/lib/stages-actions";
import {
  V3_PART_STATUTS,
  V3_PERIODES,
  V3_STAFF_ROLES,
  V3_STAGE_CATEGORIES,
  V3_STAGE_SEXES,
  V3_STAGE_STATUTS,
  V3_STAGE_TYPES,
  v3BaseParticipants,
  v3BornesPeriode,
  v3FormatDH,
  v3JoursStage,
  v3KpiStages,
  v3PeriodeStage,
  v3StageDansPeriode,
  type V3PartStatut,
  type V3Periode,
  type V3Stage,
  type V3StageJoueur,
  type V3StagesLoad,
  type V3StaffRole,
} from "@/v3/lib/stages-types";

const VERT = "var(--v3-green, #006233)";
const card: React.CSSProperties = { background: "#fff", border: "1px solid var(--v3-line, #e5e7eb)", borderRadius: 14, padding: 12 };
const chip = (on: boolean): React.CSSProperties => ({
  border: `1px solid ${on ? VERT : "var(--v3-line, #d1d5db)"}`,
  background: on ? "#e8f5ee" : "#fff",
  color: on ? VERT : "#111827",
  borderRadius: 999,
  padding: "6px 11px",
  fontSize: 13,
  fontWeight: on ? 700 : 500,
  whiteSpace: "nowrap",
});
const badge = (bg: string, fg: string): React.CSSProperties => ({
  background: bg, color: fg, borderRadius: 999, padding: "2px 8px", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap",
});
const STATUT_COULEUR: Record<string, [string, string]> = {
  realise: ["#e8f5ee", "#006233"],
  programme: ["#e0ecff", "#1d4ed8"],
  annule: ["#fde8e8", "#b91c1c"],
  reporte: ["#fff4e0", "#b45309"],
};
const nomJ = (j?: V3StageJoueur) => (j ? `${j.prenom} ${j.nom}`.trim() : "—");

type Onglet = "stages" | "participants" | "calendrier";

export function StagesView({ load, today }: { load: V3StagesLoad; today: string }) {
  const router = useRouter();
  const [periode, setPeriode] = useState<V3Periode>("lancement");
  const [perso, setPerso] = useState({ du: "", au: "" });
  const [cat, setCat] = useState("");
  const [sexe, setSexe] = useState("");
  const [type, setType] = useState("");
  const [onglet, setOnglet] = useState<Onglet>("stages");
  const [fiche, setFiche] = useState<V3Stage | null>(null);
  const [form, setForm] = useState<V3Stage | "new" | null>(null);
  const [q, setQ] = useState("");

  const joueurs = useMemo(() => new Map(load.joueurs.map((j) => [j.id, j])), [load.joueurs]);
  const bornes = v3BornesPeriode(periode, today, perso);
  const stages = useMemo(
    () =>
      load.stages.filter(
        (s) =>
          v3StageDansPeriode(s, bornes.du, bornes.au) &&
          (!cat || s.categorie === cat) &&
          (!sexe || s.sexe === sexe) &&
          (!type || s.type === type)
      ),
    [load.stages, bornes.du, bornes.au, cat, sexe, type]
  );
  const kpi = v3KpiStages(stages, joueurs);
  const base = useMemo(() => v3BaseParticipants(stages, joueurs), [stages, joueurs]);

  if (!load.ready) {
    return (
      <div className="v3-card" style={card}>
        <p className="v3-h1">Stages nationaux</p>
        <p>Module indisponible : {load.error ?? "données non chargées"}.</p>
      </div>
    );
  }

  function exporterCsv() {
    const lignes = [
      ["Intitulé", "Catégorie", "Sexe", "Type", "Début", "Fin", "Statut", "Jours", "Participants", "Effectif annoncé", "Staff", "Séances", "Heures terrains", "Nuitées", "Coût hébergement (DH)", "Données estimées"],
      ...stages.map((s) => [
        s.intitule, s.categorie ?? "", V3_STAGE_SEXES[s.sexe], V3_STAGE_TYPES[s.type], s.dateDebut, s.dateFin, V3_STAGE_STATUTS[s.statut],
        String(v3JoursStage(s)), String(s.participants.length), s.effectifAnnonce != null ? String(s.effectifAnnonce) : "",
        s.staff.map((x) => x.nom).join(" / "), String(s.seances), String(Math.round((s.minutesTerrains / 60) * 10) / 10),
        String(s.nuitees), s.coutHebergement != null ? String(s.coutHebergement) : "non renseigné", s.estime ? "oui" : "non",
      ]),
    ];
    const csv = "﻿" + lignes.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `stages-cne-${bornes.du}-${bornes.au}.csv`.replace("2000-01-01", "lancement").replace("-2100-12-31", "");
    a.click();
  }

  const kpis: [string, string, string?][] = [
    ["Stages réalisés", String(kpi.realises)],
    ["Stages programmés", String(kpi.programmes)],
    ["Journées de stage", String(kpi.journees)],
    ["Participations cumulées", String(kpi.participations), kpi.participationsNonNominatives ? `dont ${kpi.participationsNonNominatives} non nominatives` : undefined],
    ["Joueurs différents", String(kpi.joueursUniques)],
    ["Clubs représentés", String(kpi.clubs), kpi.clubs ? undefined : "clubs non renseignés"],
    ["Entraîneurs mobilisés", String(kpi.entraineurs)],
    ["Nuitées", String(kpi.nuitees)],
    ["Repas", "Non renseigné"],
    ["Heures terrains", `${kpi.heuresTerrains} h`, "dont historique estimé"],
    ["Coût connu", v3FormatDH(kpi.coutConnu), kpi.stagesSansCout ? `${kpi.stagesSansCout} stage(s) sans coût renseigné` : "hébergement"],
  ];

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div>
          <p className="v3-h1" style={{ margin: 0 }}>🏆 Stages nationaux</p>
          <p style={{ margin: "2px 0 0", fontSize: 13, color: "var(--v3-muted, #6b7280)" }}>
            Détection, perfectionnement et préparation — accès administrateurs
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={exporterCsv}>
            ⬇︎ Exporter (Excel)
          </button>
          <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={() => setForm("new")}>
            + Nouveau stage
          </button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 2 }}>
        {(Object.keys(V3_PERIODES) as V3Periode[]).map((p) => (
          <button key={p} type="button" style={chip(periode === p)} onClick={() => setPeriode(p)}>
            {V3_PERIODES[p]}
          </button>
        ))}
      </div>
      {periode === "perso" ? (
        <div style={{ display: "flex", gap: 8 }}>
          <input type="date" className="v3-input" value={perso.du} onChange={(e) => setPerso((x) => ({ ...x, du: e.target.value }))} />
          <input type="date" className="v3-input" value={perso.au} onChange={(e) => setPerso((x) => ({ ...x, au: e.target.value }))} />
        </div>
      ) : null}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 8 }}>
        <select className="v3-input" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Toutes catégories</option>
          {V3_STAGE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className="v3-input" value={sexe} onChange={(e) => setSexe(e.target.value)}>
          <option value="">Garçons, filles, mixtes</option>
          {Object.entries(V3_STAGE_SEXES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="v3-input" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Tous types</option>
          {Object.entries(V3_STAGE_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8 }}>
        {kpis.map(([l, v, sub]) => (
          <div key={l} style={card}>
            <p style={{ margin: 0, fontSize: 12, color: "var(--v3-muted, #6b7280)" }}>{l}</p>
            <p style={{ margin: "4px 0 0", fontSize: 22, fontWeight: 800, color: v === "Non renseigné" ? "#9ca3af" : "#111827" }}>{v}</p>
            {sub ? <p style={{ margin: "2px 0 0", fontSize: 11, color: "var(--v3-muted, #6b7280)" }}>{sub}</p> : null}
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: 6 }}>
        {([["stages", `Stages (${stages.length})`], ["participants", `Participants (${base.length})`], ["calendrier", "Calendrier"]] as [Onglet, string][]).map(([k, l]) => (
          <button key={k} type="button" style={chip(onglet === k)} onClick={() => setOnglet(k)}>{l}</button>
        ))}
      </div>

      {onglet === "stages" ? (
        <div style={{ display: "grid", gap: 8 }}>
          {!stages.length ? <p style={{ color: "var(--v3-muted)" }}>Aucun stage sur cette période.</p> : null}
          {stages.map((s) => <StageCarte key={s.id} s={s} onOpen={() => setFiche(s)} />)}
        </div>
      ) : onglet === "participants" ? (
        <div style={{ display: "grid", gap: 8 }}>
          <input className="v3-input" placeholder="Rechercher un joueur ou un club…" value={q} onChange={(e) => setQ(e.target.value)} />
          {base
            .filter((f) => !q || `${nomJ(f.joueur)} ${f.joueur.club ?? ""}`.toLowerCase().includes(q.toLowerCase()))
            .map((f) => (
              <details key={f.joueur.id} style={card}>
                <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 8, listStyle: "none" }}>
                  <span>
                    <strong>{nomJ(f.joueur)}</strong>{" "}
                    <span style={{ fontSize: 12, color: "var(--v3-muted)" }}>
                      {[f.joueur.club, f.joueur.categorie, f.joueur.naissance?.slice(0, 4)].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    {f.joueur.permanent ? <span style={badge("#e8f5ee", "#006233")}>Effectif CNE</span> : <span style={badge("#f3f4f6", "#374151")}>Stage</span>}
                    <span style={badge("#e0ecff", "#1d4ed8")}>{f.stages.length} stage{f.stages.length > 1 ? "s" : ""}</span>
                  </span>
                </summary>
                <div style={{ marginTop: 8, fontSize: 13, display: "grid", gap: 4 }}>
                  <p style={{ margin: 0 }}>Premier stage : {v3PeriodeStage({ dateDebut: f.premier, dateFin: f.premier })} · Dernier : {v3PeriodeStage({ dateDebut: f.dernier, dateFin: f.dernier })}</p>
                  {f.entraineurs.length ? <p style={{ margin: 0 }}>Encadrement rencontré : {f.entraineurs.join(", ")}</p> : null}
                  {f.observations.length ? <p style={{ margin: 0 }}>Observations : {f.observations.join(" · ")}</p> : null}
                  <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                    {f.stages.map((s) => (
                      <li key={s.id}>
                        <button type="button" style={{ background: "none", border: 0, padding: 0, color: VERT, textDecoration: "underline", cursor: "pointer" }} onClick={() => setFiche(s)}>
                          {s.intitule}
                        </button>{" "}
                        — {v3PeriodeStage(s)}
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            ))}
        </div>
      ) : (
        <Calendrier stages={stages} today={today} onOpen={setFiche} />
      )}

      {fiche ? (
        <FicheStage
          s={load.stages.find((x) => x.id === fiche.id) ?? fiche}
          joueurs={joueurs}
          onClose={() => setFiche(null)}
          onEdit={() => { setForm(fiche); setFiche(null); }}
          onChanged={() => router.refresh()}
        />
      ) : null}
      {form ? (
        <FormStage
          initial={form === "new" ? null : form}
          load={load}
          onClose={() => setForm(null)}
          onSaved={() => { setForm(null); router.refresh(); }}
        />
      ) : null}
    </div>
  );
}

function StageCarte({ s, onOpen }: { s: V3Stage; onOpen: () => void }) {
  const [bg, fg] = STATUT_COULEUR[s.statut] ?? ["#f3f4f6", "#374151"];
  const nb = s.participants.length || s.effectifAnnonce || 0;
  return (
    <button type="button" onClick={onOpen} style={{ ...card, textAlign: "left", cursor: "pointer", display: "grid", gap: 6, borderLeft: `4px solid ${fg}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "start" }}>
        <strong style={{ fontSize: 15 }}>{s.intitule}</strong>
        <span style={badge(bg, fg)}>{V3_STAGE_STATUTS[s.statut]}</span>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 12 }}>
        <span style={badge("#f3f4f6", "#111827")}>📅 {v3PeriodeStage(s)}</span>
        {s.categorie ? <span style={badge("#fff4e0", "#92400e")}>{s.categorie}</span> : null}
        <span style={badge("#f3f4f6", "#374151")}>{V3_STAGE_SEXES[s.sexe]}</span>
        <span style={badge("#eef2ff", "#3730a3")}>{V3_STAGE_TYPES[s.type]}</span>
        {s.estime ? <span style={badge("#fef9c3", "#854d0e")}>Historique estimé</span> : null}
      </div>
      <p style={{ margin: 0, fontSize: 13, color: "var(--v3-muted, #4b5563)" }}>
        👥 {nb ? `${nb} joueur(se)s${!s.participants.length && s.effectifAnnonce ? " (non nominatif)" : ""}` : "Participants non renseignés"}
        {s.staff.length ? ` · 👤 ${s.staff.map((x) => x.nom).join(", ")}` : ""}
        {s.nuitees ? ` · 🛏️ ${s.nuitees} nuitées` : ""}
      </p>
    </button>
  );
}

function Calendrier({ stages, today, onOpen }: { stages: V3Stage[]; today: string; onOpen: (s: V3Stage) => void }) {
  const parMois = new Map<string, V3Stage[]>();
  for (const s of [...stages].sort((a, b) => a.dateDebut.localeCompare(b.dateDebut))) {
    const k = s.dateDebut.slice(0, 7);
    parMois.set(k, [...(parMois.get(k) ?? []), s]);
  }
  const max = Math.max(1, ...[...parMois.values()].map((l) => l.length));
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {!parMois.size ? <p style={{ color: "var(--v3-muted)" }}>Aucun stage sur cette période.</p> : null}
      {[...parMois.entries()].map(([mois, list]) => (
        <div key={mois} style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <strong style={{ textTransform: "capitalize" }}>
              {new Date(`${mois}-15T12:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" })}
            </strong>
            <span style={{ flex: 1, height: 8, background: "#f3f4f6", borderRadius: 99, maxWidth: 160 }}>
              <span style={{ display: "block", height: 8, borderRadius: 99, background: VERT, width: `${(list.length / max) * 100}%` }} />
            </span>
            <span style={{ fontSize: 12 }}>{list.length} stage{list.length > 1 ? "s" : ""}</span>
          </div>
          <ul style={{ margin: "8px 0 0", padding: 0, listStyle: "none", display: "grid", gap: 4 }}>
            {list.map((s) => {
              const etat = s.dateFin < today ? "Passé" : s.dateDebut > today ? "À venir" : "En cours";
              return (
                <li key={s.id}>
                  <button type="button" onClick={() => onOpen(s)} style={{ background: "none", border: 0, padding: 0, textAlign: "left", cursor: "pointer", fontSize: 13 }}>
                    <strong>{s.dateDebut.slice(8)}{s.dateFin !== s.dateDebut ? `–${s.dateFin.slice(8)}` : ""}</strong> · {s.intitule}{" "}
                    <span style={badge(etat === "Passé" ? "#f3f4f6" : etat === "En cours" ? "#e8f5ee" : "#e0ecff", "#374151")}>{etat}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Ligne({ l, v }: { l: string; v: React.ReactNode }) {
  if (v == null || v === "") return null;
  return (
    <p style={{ margin: 0, fontSize: 13 }}>
      <span style={{ color: "var(--v3-muted, #6b7280)" }}>{l} : </span>
      {v}
    </p>
  );
}

function FicheStage({ s, joueurs, onClose, onEdit, onChanged }: {
  s: V3Stage; joueurs: Map<string, V3StageJoueur>; onClose: () => void; onEdit: () => void; onChanged: () => void;
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const parts = [...s.participants].sort((a, b) => nomJ(joueurs.get(a.joueurId)).localeCompare(nomJ(joueurs.get(b.joueurId)), "fr"));
  return (
    <div className="v3-panel-backdrop" onClick={onClose}>
      <div className="v3-sheet" style={{ display: "grid", gap: 12, maxHeight: "90vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
          <p className="v3-h1" style={{ margin: 0 }}>{s.intitule}</p>
          <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={onClose}>Fermer</button>
        </div>
        {s.estime ? (
          <p style={{ margin: 0, fontSize: 12, background: "#fef9c3", color: "#854d0e", borderRadius: 10, padding: "6px 10px" }}>
            Données historiques en partie estimées (horaires, terrains). Participants = convocations, présence individuelle non confirmée.
          </p>
        ) : null}

        <section style={{ display: "grid", gap: 3 }}>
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

        <section style={{ display: "grid", gap: 6 }}>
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
                  disabled={pending}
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

        <section style={{ display: "grid", gap: 3 }}>
          <strong>Staff</strong>
          {s.staff.length
            ? s.staff.map((x, i) => <Ligne key={i} l={V3_STAFF_ROLES[x.role]} v={x.nom} />)
            : <p style={{ margin: 0, fontSize: 13, color: "var(--v3-muted)" }}>Non renseigné</p>}
        </section>

        <section style={{ display: "grid", gap: 3 }}>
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

        <section style={{ display: "grid", gap: 3 }}>
          <strong>Documents</strong>
          <p style={{ margin: 0, fontSize: 13, color: "var(--v3-muted)" }}>Lettre FRMT, convocations, programme, rapport, photos : ajout de pièces jointes prévu en phase 2.</p>
          <Ligne l="Notes" v={s.notes} />
        </section>

        {msg ? <p style={{ color: "#b91c1c", margin: 0 }}>{msg}</p> : null}
        <div style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
          <button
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
          </button>
          <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={onEdit}>Modifier</button>
        </div>
      </div>
    </div>
  );
}

function FormStage({ initial, load, onClose, onSaved }: {
  initial: V3Stage | null; load: V3StagesLoad; onClose: () => void; onSaved: () => void;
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
      <div className="v3-sheet" style={{ display: "grid", gap: 10, maxHeight: "90vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <p className="v3-h1" style={{ margin: 0 }}>{initial ? "Modifier le stage" : "Nouveau stage"}</p>
          <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={onClose}>Fermer</button>
        </div>
        <label className="v3-label">Intitulé<input className="v3-input" value={f.intitule} onChange={(e) => set("intitule", e.target.value)} placeholder="Stage national U12 garçons" /></label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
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

        <div style={{ display: "grid", gap: 6 }}>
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

        <div style={{ display: "grid", gap: 6 }}>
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
          <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
            <label className="v3-label">Lieu<input className="v3-input" value={f.lieu ?? ""} onChange={(e) => set("lieu", e.target.value)} /></label>
            <label className="v3-label">Hébergement (besoin)<input className="v3-input" value={f.hebergement ?? ""} onChange={(e) => set("hebergement", e.target.value)} /></label>
            <label className="v3-label">Restauration<input className="v3-input" value={f.restauration ?? ""} onChange={(e) => set("restauration", e.target.value)} /></label>
            <label className="v3-label">Transport<input className="v3-input" value={f.transport ?? ""} onChange={(e) => set("transport", e.target.value)} /></label>
            <label className="v3-label">Matériel<input className="v3-input" value={f.materiel ?? ""} onChange={(e) => set("materiel", e.target.value)} /></label>
            <label className="v3-label">Autres besoins<input className="v3-input" value={f.autresBesoins ?? ""} onChange={(e) => set("autresBesoins", e.target.value)} /></label>
            <label className="v3-label">Notes<textarea className="v3-input" rows={3} value={f.notes ?? ""} onChange={(e) => set("notes", e.target.value)} /></label>
          </div>
        </details>
        <p style={{ margin: 0, fontSize: 12, color: "var(--v3-muted)" }}>
          Les séances se créent dans Programme et l'hébergement dans Hébergement, comme aujourd'hui. Les participants occasionnels ne reçoivent aucun compte.
        </p>
        {err ? <p style={{ color: "#b91c1c", margin: 0 }}>{err}</p> : null}
        <button
          type="button"
          className="v3-btn v3-btn-primary"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await saveStageAction({ ...f, responsableId: f.responsableId || null });
              if (!r.ok) setErr(r.error);
              else onSaved();
            })
          }
        >
          {pending ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </div>
  );
}
