"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { timeToMinutes } from "@/v3/lib/creneau";
import { v3CreneauAffiche, v3FormatJourLong, v3JourChip, v3ShiftWeek, v3TodayISO, v3WeekDates } from "@/v3/lib/format";
import { V3_COURTS_TENNIS_IDS } from "@/v3/lib/lieux";
import { V3_SCOPE_LIBRE, v3PeutModifierSeance, type V3CoachScope } from "@/v3/lib/coach-scope";
import { rafraichirOccupationSemaine } from "@/v3/lib/occupancy-actions";
import type { V3OccupationBloc, V3OccupationJour, V3OccupationNavigation } from "@/v3/lib/occupancy.server";
import type { V3ProgrammeLoad, V3SeanceView } from "@/v3/lib/programme-types";
import {
  V3_OCC_ROW,
  v3BandeauOccupation,
  v3BlocsEnConflit,
  v3ColonnesTriees,
  v3HeuresOccupees,
  v3LabelHeures,
  v3PlageAuto,
  v3PlageComplete,
} from "@/v3/lib/terrains-ui";
import { ProgrammeDayStrip } from "./ProgrammeDayStrip";
import { SeanceForm, type V3SeanceSaved } from "./SeanceForm";
import { V3Empty } from "./V3Empty";

const HIDE_KEY = "v3-terrains-masquer-vides";
const MODE_KEY = "v3-terrains-mode-jour";

type Props = {
  navigation: V3OccupationNavigation;
  date: string;
  canEdit: boolean;
  canAddPersonnes?: boolean;
  programme?: V3ProgrammeLoad | null;
  /** Compte coach : ne modifie que ses propres séances. */
  scope?: V3CoachScope;
};

const cacheSemaines = new Map<string, V3OccupationNavigation>();

function joueursBloc(bloc: V3OccupationBloc): string {
  const names = bloc.joueursCourts;
  if (!names.length) return "";
  if (names.length <= 3) return names.join(", ");
  return `${names.slice(0, 3).join(", ")} +${names.length - 3}`;
}

function heatTone(minutes: number): string {
  if (minutes <= 0) return "is-empty";
  if (minutes <= 120) return "is-low";
  if (minutes <= 240) return "is-mid";
  return "is-high";
}

export function TerrainsOccupancy({
  navigation,
  date,
  canEdit,
  canAddPersonnes = false,
  programme = null,
  scope = V3_SCOPE_LIBRE,
}: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [pack, setPack] = useState(navigation);
  const [jour, setJour] = useState(date);
  const jourRef = useRef(date);
  const packRef = useRef(navigation);
  const demande = useRef(0);
  const [editId, setEditId] = useState<string | null>(null);
  packRef.current = pack;
  jourRef.current = jour;
  const today = v3TodayISO();
  const days = v3WeekDates(jour);
  const packOk = pack.weekStart === days[0];
  const data: V3OccupationJour = {
    date: jour,
    terrains: pack.terrains,
    creneaux: [],
    blocs: packOk ? (pack.parJour[jour] ?? []) : [],
    joursSemaine: packOk
      ? pack.joursSemaine
      : days.map((d) => ({ date: d, count: 0, couleur: null })),
    taux: 0,
  };
  const semaine = packOk ? pack.semaine : { days, terrains: pack.terrains, cells: [] };
  const currentWeek = v3WeekDates(today)[0] === days[0];
  const [vue, setVue] = useState<"jour" | "semaine">("jour");
  const [hideEmpty, setHideEmpty] = useState(false);
  const [fullDay, setFullDay] = useState(false);
  const [mode, setMode] = useState<"liste" | "grille">("grille");
  const [detail, setDetail] = useState<V3OccupationBloc | null>(null);
  const [editing, setEditing] = useState<V3SeanceView | null>(null);
  /** Création depuis un créneau libre : date, heure et terrain pré-remplis. */
  const [creation, setCreation] = useState<{ date: string; heure: string; terrainId: string } | null>(null);
  const [nowMin, setNowMin] = useState(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  });

  useEffect(() => {
    setHideEmpty(window.localStorage.getItem(HIDE_KEY) === "1");
    const saved = window.localStorage.getItem(MODE_KEY);
    if (saved === "liste" || saved === "grille") setMode(saved);
    else if (window.matchMedia("(max-width: 899px)").matches) setMode("liste");
  }, []);

  useEffect(() => {
    if (!detail) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setDetail(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detail]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = new Date();
      setNowMin(now.getHours() * 60 + now.getMinutes());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const sorted = useMemo(() => v3ColonnesTriees(data.terrains, data.blocs), [data.terrains, data.blocs]);
  const columns = hideEmpty
    ? sorted.filter((t) => data.blocs.some((b) => b.terrainId === t.id))
    : sorted;
  const plage = fullDay ? v3PlageComplete() : v3PlageAuto(data.blocs);
  const hours: number[] = [];
  for (let min = plage.start; min < plage.end; min += 60) hours.push(min);
  const conflicts = useMemo(() => v3BlocsEnConflit(data.blocs), [data.blocs]);
  const bodyHeight = hours.length * V3_OCC_ROW;

  const stripSeances = data.joursSemaine.flatMap((day) =>
    Array.from({ length: day.count }, (_, i) => ({
      id: `${day.date}-${i}`,
      programmeId: "",
      dateSeance: day.date,
      heureDebut: "00:00",
      dureeMinutes: 60,
      axeId: "",
      axe2Id: null,
      axeNom: "",
      axeEmoji: "",
      axeCouleur: day.couleur ?? "#006233",
      axeCle: "",
      lieuRequis: false,
      axe2Nom: null,
      axe2Emoji: null,
      terrainId: null,
      terrainNom: null,
      lieu: null,
      coachId: null,
      coachNom: null,
      coach2Id: null,
      coach2Nom: null,
      note: null,
      modifiee: false,
      annulee: false,
      statutProgramme: "publie",
      joueurs: [],
    }))
  );

  useEffect(() => {
    cacheSemaines.set(navigation.weekStart, navigation);
    setPack((cur) => {
      const voulu = v3WeekDates(jourRef.current)[0];
      if (navigation.weekStart !== voulu && cur.weekStart === voulu) return cur;
      return navigation;
    });
  }, [navigation]);

  useEffect(() => {
    let vivant = true;
    for (const decalage of [-1, 1]) {
      const cible = v3ShiftWeek(navigation.weekStart, decalage);
      const week = v3WeekDates(cible)[0]!;
      if (cacheSemaines.has(week)) continue;
      void rafraichirOccupationSemaine(cible).then((fresh) => {
        if (vivant && fresh) cacheSemaines.set(fresh.weekStart, fresh);
      });
    }
    return () => {
      vivant = false;
    };
  }, [navigation.weekStart]);

  useEffect(() => {
    if (!editId || !programme) return;
    const seance = programme.seances.find((s) => s.id === editId) ?? null;
    if (!seance) return;
    setEditing(seance);
    setEditId(null);
  }, [editId, programme]);

  useEffect(() => {
    function onPop() {
      const param = new URL(window.location.href).searchParams.get("date");
      if (param && /^\d{4}-\d{2}-\d{2}$/.test(param) && param !== jourRef.current) go(param);
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [canEdit]);

  function go(next: string) {
    const week = v3WeekDates(next)[0]!;
    if (next === jourRef.current && packRef.current.weekStart === week) return;
    jourRef.current = next;
    setJour(next);
    setDetail(null);
    if (week !== packRef.current.weekStart) {
      const id = ++demande.current;
      const cached = cacheSemaines.get(week);
      if (cached) {
        packRef.current = cached;
        setPack(cached);
      }
      void rafraichirOccupationSemaine(next).then((fresh) => {
        if (!fresh || demande.current !== id) return;
        if (v3WeekDates(jourRef.current)[0] !== fresh.weekStart) return;
        cacheSemaines.set(fresh.weekStart, fresh);
        packRef.current = fresh;
        setPack(fresh);
      });
    }
    const url = `/v3/terrains?date=${next}`;
    if (window.location.pathname + window.location.search !== url) {
      window.history.replaceState(window.history.state, "", url);
    }
  }

  const jourAffiche = jour;
  const chargement = !packOk;

  function shiftDay(delta: number) {
    const [y, m, d] = jourAffiche.split("-").map(Number);
    const next = new Date(y!, (m ?? 1) - 1, (d ?? 1) + delta);
    go(
      `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`
    );
  }

  function changeMode(next: "liste" | "grille") {
    setMode(next);
    window.localStorage.setItem(MODE_KEY, next);
  }

  const terrainNom = (id: string) => data.terrains.find((t) => t.id === id)?.nom ?? "";
  const blocsListe = [...data.blocs].sort(
    (a, b) =>
      timeToMinutes(a.heureDebut) - timeToMinutes(b.heureDebut) ||
      terrainNom(a.terrainId).localeCompare(terrainNom(b.terrainId), "fr")
  );

  function toggleHide() {
    setHideEmpty((prev) => {
      const next = !prev;
      window.localStorage.setItem(HIDE_KEY, next ? "1" : "0");
      return next;
    });
  }

  const gridCols = `64px ${columns
    .map((t) => (data.blocs.some((b) => b.terrainId === t.id) ? "minmax(132px, 1fr)" : "56px"))
    .join(" ")}`;

  const minutesAt = (terrainId: string, date: string) =>
    semaine.cells.find((c) => c.terrainId === terrainId && c.date === date)?.minutes ?? 0;

  return (
    <div className="v3-occ" data-pending={chargement ? "true" : "false"} aria-busy={chargement}>
      {chargement ? (
        <div className="v3-occ-loading" role="status">
          <span className="v3-occ-spinner" aria-hidden="true" />
          Chargement du {v3FormatJourLong(jour)}…
        </div>
      ) : null}
      <div className="v3-vue-toggle v3-occ-vue" role="group" aria-label="Vue">
        <button type="button" data-active={vue === "jour" ? "true" : "false"} onClick={() => setVue("jour")}>
          Jour
        </button>
        <button type="button" data-active={vue === "semaine" ? "true" : "false"} onClick={() => setVue("semaine")}>
          Semaine
        </button>
      </div>

      {vue === "semaine" ? (
        <>
          <div className="v3-occ-nav">
            <button
              type="button"
              className="v3-icon-btn"
              aria-label="Semaine précédente"
              onClick={() => go(v3ShiftWeek(days[0]!, -1))}
            >
              ‹
            </button>
            <p className="v3-prog-title">
              {v3JourChip(days[0]!)} – {v3JourChip(days[6]!)}
            </p>
            <button
              type="button"
              className="v3-icon-btn"
              aria-label="Semaine suivante"
              onClick={() => go(v3ShiftWeek(days[0]!, 1))}
            >
              ›
            </button>
          </div>
          {!currentWeek ? (
            <button type="button" className="v3-today-link" onClick={() => go(today)}>
              Cette semaine
            </button>
          ) : null}
          <div className="v3-heat-scroll">
            <table className="v3-heat">
              <thead>
                <tr>
                  <th>Lieu</th>
                  {semaine.days.map((day) => (
                    <th key={day}>
                      <button
                        type="button"
                        className="v3-heat-day"
                        style={{
                          background: "none",
                          border: 0,
                          padding: "6px 4px",
                          font: "inherit",
                          fontWeight: 700,
                          color: day === today ? "var(--frmt-green, #006233)" : "inherit",
                          textDecoration: "underline",
                          textUnderlineOffset: 3,
                          cursor: "pointer",
                        }}
                        onClick={() => {
                          setVue("jour");
                          go(day);
                        }}
                      >
                        {v3JourChip(day)}
                      </button>
                    </th>
                  ))}
                  <th>Total semaine</th>
                </tr>
              </thead>
              <tbody>
                {semaine.terrains.map((terrain) => {
                  const total = semaine.days.reduce((sum, day) => sum + minutesAt(terrain.id, day), 0);
                  return (
                    <tr key={terrain.id}>
                      <th>{terrain.nom.split(" · ")[0]}</th>
                      {semaine.days.map((day) => {
                        const minutes = minutesAt(terrain.id, day);
                        return (
                          <td key={day}>
                            <button
                              type="button"
                              className={`v3-heat-cell ${heatTone(minutes)}`}
                              onClick={() => {
                                setVue("jour");
                                go(day);
                              }}
                            >
                              {minutes > 0 ? v3LabelHeures(minutes) : ""}
                            </button>
                          </td>
                        );
                      })}
                      <td className="v3-heat-total">{total > 0 ? v3LabelHeures(total) : "0h"}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th>Total courts</th>
                  {semaine.days.map((day) => {
                    const total = semaine.terrains
                      .filter((t) => V3_COURTS_TENNIS_IDS.includes(t.id))
                      .reduce((sum, t) => sum + minutesAt(t.id, day), 0);
                    return (
                      <td key={day} className="v3-heat-total">
                        {total > 0 ? v3LabelHeures(total) : "0h"}
                      </td>
                    );
                  })}
                  <td className="v3-heat-total">
                    {v3LabelHeures(
                      semaine.days.reduce(
                        (sum, day) =>
                          sum +
                          semaine.terrains
                            .filter((t) => V3_COURTS_TENNIS_IDS.includes(t.id))
                            .reduce((daySum, t) => daySum + minutesAt(t.id, day), 0),
                        0
                      )
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      ) : (
        <>
      <div className="v3-occ-nav">
        <button type="button" className="v3-icon-btn" aria-label="Jour précédent" onClick={() => shiftDay(-1)}>
          ‹
        </button>
        <p className="v3-prog-title">{v3FormatJourLong(jourAffiche)}</p>
        <button type="button" className="v3-icon-btn" aria-label="Jour suivant" onClick={() => shiftDay(1)}>
          ›
        </button>
      </div>
      {jourAffiche !== today ? (
        <button type="button" className="v3-today-link" onClick={() => go(today)}>
          Aujourd&apos;hui
        </button>
      ) : null}
      <ProgrammeDayStrip days={days} selectedDay={jourAffiche} seances={stripSeances} onSelect={go} ancrage="strip" />

      {chargement ? null : <p className="v3-lead">{v3BandeauOccupation(data.terrains, data.blocs)}</p>}
      {data.blocs.some((b) => b.stageNom) ? (
        <p className="v3-occ-legende">
          <span className="v3-occ-leg-stage">🏆 Stages : {v3LabelHeures(data.blocs.filter((b) => b.stageNom).reduce((m, b) => m + b.dureeMinutes, 0))}</span>
          <span>Joueurs permanents : {v3LabelHeures(data.blocs.filter((b) => !b.stageNom && b.kind === "seance").reduce((m, b) => m + b.dureeMinutes, 0))}</span>
          {conflicts.size ? <span className="v3-occ-leg-conflit">⚠ {conflicts.size} conflit(s)</span> : null}
        </p>
      ) : null}
      <div className="v3-occ-tools">
        <div className="v3-vue-toggle v3-occ-mode" role="group" aria-label="Affichage">
          <button type="button" data-active={mode === "liste" ? "true" : "false"} onClick={() => changeMode("liste")}>
            Liste
          </button>
          <button type="button" data-active={mode === "grille" ? "true" : "false"} onClick={() => changeMode("grille")}>
            Grille
          </button>
        </div>
        {mode === "grille" ? (
          <>
        <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={toggleHide}>
          {hideEmpty ? "Afficher les vides" : "Masquer les vides"}
        </button>
        <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setFullDay((v) => !v)}>
          {fullDay ? "Plage auto" : "Journée complète"}
        </button>
          </>
        ) : null}
      </div>

      {data.terrains.length === 0 ? (
        <V3Empty
          title="Aucun terrain"
          text="Aucun lieu V3 lu depuis infrastructures (courts 1 à 5, salle fitness, physique extérieur)."
        />
      ) : chargement ? null : mode === "liste" ? (
        blocsListe.length === 0 ? (
          <V3Empty title="Tout est libre" text="Aucune séance ni réservation ce jour-là." />
        ) : (
          <div className="v3-occ-list">
            {blocsListe.map((bloc) => {
              const conflict = conflicts.has(bloc.id);
              const nom = terrainNom(bloc.terrainId).split(" · ")[0] || bloc.lieu || "";
              const enCours =
                data.date === today &&
                nowMin >= timeToMinutes(bloc.heureDebut) &&
                nowMin < timeToMinutes(bloc.heureDebut) + bloc.dureeMinutes;
              return (
                <button
                  key={bloc.id}
                  type="button"
                  className={`v3-occ-card${conflict ? " is-conflict" : ""}`}
                  style={{ borderLeftColor: bloc.couleur || "var(--v3-green)" }}
                  onClick={() => setDetail(bloc)}
                >
                  <div className="v3-occ-card-top">
                    <strong>{bloc.horaire}</strong>
                    <span className="v3-occ-card-lieu">{nom}</span>
                    {enCours ? <span className="v3-occ-live">En cours</span> : null}
                    {conflict ? <span className="v3-occ-warn-pill">⚠ Conflit</span> : null}
                  </div>
                  {bloc.axes.length ? (
                    <div className="v3-occ-axes">
                      {bloc.axes.map((axe) => (
                        <span key={axe.label} className="v3-occ-axe" style={{ background: axe.couleur || "#64748b" }}>
                          {axe.label}
                        </span>
                      ))}
                    </div>
                  ) : bloc.axeLabel ? (
                    <span className="v3-occ-card-sub">{bloc.axeLabel}</span>
                  ) : null}
                  {bloc.joueursComplets.length ? (
                    <span className="v3-occ-card-joueurs">{bloc.joueursCourts.join(" · ")}</span>
                  ) : null}
                  {bloc.coachNom ? <span className="v3-occ-card-sub">👤 {bloc.coachNom}</span> : null}
                </button>
              );
            })}
          </div>
        )
      ) : (
        <div className="v3-occ-scroll">
          <div className="v3-occ-head" style={{ gridTemplateColumns: gridCols }}>
            <div className="v3-occ-corner">Heure</div>
            {columns.map((terrain) => {
              const minutes = v3HeuresOccupees(data.blocs.filter((b) => b.terrainId === terrain.id));
              const empty = minutes === 0;
              return (
                <div key={terrain.id} className={`v3-occ-colhead${empty ? " is-empty" : ""}`}>
                  <strong>{empty ? terrain.nom.split(" · ")[0] : terrain.nom}</strong>
                  <span>{empty ? "libre toute la journée" : `${v3LabelHeures(minutes)} occupées`}</span>
                </div>
              );
            })}
          </div>
          <div className="v3-occ-body" style={{ gridTemplateColumns: gridCols, height: bodyHeight }}>
            <div className="v3-occ-hours">
              {hours.map((min) => (
                <div key={min} className="v3-occ-hour" style={{ height: V3_OCC_ROW }}>
                  {`${Math.floor(min / 60)}h`}
                </div>
              ))}
            </div>
            {columns.map((terrain) => {
              const empty = !data.blocs.some((b) => b.terrainId === terrain.id);
              const blocs = data.blocs.filter((b) => b.terrainId === terrain.id);
              // Séances simultanées (ex. salle fitness) : affichées côte à côte.
              const lanes = new Map<string, number>();
              const finsParLane: number[] = [];
              for (const bl of [...blocs].sort((x, y) => timeToMinutes(x.heureDebut) - timeToMinutes(y.heureDebut))) {
                const debut = timeToMinutes(bl.heureDebut);
                let lane = finsParLane.findIndex((fin) => fin <= debut);
                if (lane < 0) lane = finsParLane.length;
                finsParLane[lane] = debut + Math.max(1, bl.dureeMinutes);
                lanes.set(bl.id, lane);
              }
              const nbLanes = Math.max(1, finsParLane.length);
              return (
                <div key={terrain.id} className={`v3-occ-col${empty ? " is-empty" : ""}`}>
                  {hours.map((min) =>
                    canEdit && programme && V3_COURTS_TENNIS_IDS.includes(terrain.id) ? (
                      <button
                        key={min}
                        type="button"
                        className="v3-occ-slot v3-occ-slot-libre"
                        style={{ height: V3_OCC_ROW }}
                        aria-label={`Programmer une séance sur ${terrain.nom} à ${Math.floor(min / 60)}h`}
                        onClick={() =>
                          setCreation({ date: data.date, heure: `${String(Math.floor(min / 60)).padStart(2, "0")}:00`, terrainId: terrain.id })
                        }
                      />
                    ) : (
                      <div key={min} className="v3-occ-slot" style={{ height: V3_OCC_ROW }} />
                    )
                  )}
                  {blocs.map((bloc) => {
                    const start = timeToMinutes(bloc.heureDebut);
                    const top = ((start - plage.start) / 60) * V3_OCC_ROW;
                    const height = Math.max(28, (bloc.dureeMinutes / 60) * V3_OCC_ROW - 4);
                    if (start + bloc.dureeMinutes <= plage.start || start >= plage.end) return null;
                    const conflict = conflicts.has(bloc.id);
                    return (
                      <button
                        key={bloc.id}
                        type="button"
                        className={`v3-occ-bloc${conflict ? " is-conflict" : ""}${bloc.stageNom ? " is-stage" : ""}`}
                        style={{
                          top,
                          height,
                          background: bloc.couleur || "var(--v3-busy)",
                          ...(nbLanes > 1
                            ? {
                                left: `calc(${((lanes.get(bloc.id) ?? 0) * 100) / nbLanes}% + 2px)`,
                                width: `calc(${100 / nbLanes}% - 4px)`,
                                right: "auto",
                              }
                            : {}),
                        }}
                        onClick={() => setDetail(bloc)}
                      >
                        {conflict ? <span className="v3-occ-warn">⚠</span> : null}
                        <strong>{bloc.stageNom ? "🏆 " : ""}{bloc.horaire}</strong>
                        {joueursBloc(bloc) ? <span>{joueursBloc(bloc)}</span> : null}
                      </button>
                    );
                  })}
                </div>
              );
            })}
            {data.date === today && nowMin >= plage.start && nowMin <= plage.end ? (
              <div
                className="v3-occ-now"
                style={{ top: ((nowMin - plage.start) / 60) * V3_OCC_ROW }}
              />
            ) : null}
          </div>
        </div>
      )}
        </>
      )}

      {detail ? (
        <div className="v3-occ-detail-backdrop" onClick={() => setDetail(null)}>
          <div
            className="v3-occ-detail"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" className="v3-occ-detail-close" onClick={() => setDetail(null)} aria-label="Fermer">
              ×
            </button>
            <p className="v3-occ-detail-time">
              {v3FormatJourLong(data.date)} · {v3CreneauAffiche(detail.heureDebut, detail.dureeMinutes, " – ")}
            </p>
            {detail.axes.length ? (
              <p className="v3-occ-axes">
                {detail.axes.map((axe) => (
                  <span key={axe.label} className="v3-occ-axe" style={{ background: axe.couleur || "#64748b" }}>
                    {axe.label}
                  </span>
                ))}
              </p>
            ) : detail.axeLabel ? (
              <p>{detail.axeLabel}</p>
            ) : null}
            {detail.lieu ? <p>{detail.lieu}</p> : null}
            <p className="v3-occ-detail-coach">👤 {detail.coachNom || "Aucun coach"}</p>
            <p className="v3-occ-detail-label">
              Joueurs{detail.joueursComplets.length ? ` (${detail.joueursComplets.length})` : ""}
            </p>
            <div className="v3-occ-joueurs">
              {detail.joueursComplets.length ? (
                detail.joueursComplets.map((nom) => (
                  <span key={nom} className="v3-occ-joueur">
                    {nom}
                  </span>
                ))
              ) : (
                <p>Aucun joueur</p>
              )}
            </div>
            {detail.stageNom ? <p><strong>🏆 Stage :</strong> {detail.stageNom}</p> : null}
            {detail.note && !detail.stageNom ? <p>{detail.note}</p> : null}
            {detail.statut ? <p>Statut : {detail.statut}</p> : null}
            {canEdit && detail.seanceId && programme && v3PeutModifierSeance(scope, programme.seances.find((x) => x.id === detail.seanceId) ?? { coachId: null, coach2Id: null }) ? (
              <button
                type="button"
                className="v3-btn v3-btn-primary"
                onClick={() => {
                  const seance = programme.seances.find((s) => s.id === detail.seanceId) ?? null;
                  const id = detail.seanceId;
                  setDetail(null);
                  if (seance) {
                    setEditing(seance);
                    return;
                  }
                  if (!id) return;
                  setEditId(id);
                  startTransition(() => {
                    router.replace(`/v3/terrains?date=${jour}`, { scroll: false });
                  });
                }}
              >
                Modifier la séance
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {creation && programme && canEdit ? (
        <SeanceForm
          key={`new-${creation.date}-${creation.heure}-${creation.terrainId}`}
          weekDate={v3WeekDates(creation.date)[0]!}
          days={v3WeekDates(creation.date)}
          axes={programme.axes}
          joueurs={programme.joueurs}
          coachs={programme.coachs}
          initial={null}
          defaultDate={creation.date}
          defaultHeure={creation.heure}
          defaultTerrainId={creation.terrainId}
          lastCoachId={scope.coachId}
          coachVerrouilleId={scope.restreintModif ? scope.coachId : null}
          maxJoueursTerrain={scope.restreintModif ? 4 : null}
          semainePubliee={programme.programme?.statut === "publie"}
          canAddPersonnes={canAddPersonnes}
          onClose={() => setCreation(null)}
          onSaved={(_result: V3SeanceSaved) => {
            setCreation(null);
            router.refresh();
          }}
        />
      ) : null}

      {editing && programme && canEdit ? (
        <SeanceForm
          key={`${v3WeekDates(data.date)[0]}-${editing.id}`}
          weekDate={v3WeekDates(data.date)[0]!}
          days={days}
          axes={programme.axes}
          joueurs={programme.joueurs}
          coachs={programme.coachs}
          initial={editing}
          defaultDate={editing.dateSeance}
          coachVerrouilleId={scope.restreintModif ? scope.coachId : null}
          maxJoueursTerrain={scope.restreintModif ? 4 : null}
          semainePubliee={programme.programme?.statut === "publie"}
          canAddPersonnes={canAddPersonnes}
          onClose={() => setEditing(null)}
          onSaved={(_result: V3SeanceSaved) => {
            setEditing(null);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
