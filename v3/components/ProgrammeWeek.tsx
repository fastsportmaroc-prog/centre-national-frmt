"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  v3CreneauAffiche,
  v3FinDepuisDuree,
  v3FormatJourLong,
  v3SemaineBandeau,
  v3ShiftWeek,
  v3TodayISO,
  v3WeekDates,
} from "@/v3/lib/format";
import { loadLectureProgrammeAction } from "@/v3/lib/notifications-actions";
import type { V3LectureProgramme, V3LectureStats } from "@/v3/lib/notifications-types";
import {
  v3DebutParDefaut,
  v3DernierCoachId,
  v3GroupesDepuisSeances,
  v3MergeGroupes,
  v3SeancesDuJour,
  v3TypingTarget,
} from "@/v3/lib/programme-ui";
import type { V3ProgrammeLoad, V3SeanceView } from "@/v3/lib/programme-types";
import {
  chargerSemaineProgrammeAction,
  copierSemainePrecedenteAction,
  deleteSeanceAction,
  dupliquerJourVersJoursAction,
  publierSemaineAction,
  saveSeanceAction,
  supprimerSeanceAction,
} from "@/v3/lib/programme-actions";
import { LectureSuivi } from "./LectureSuivi";
import { ProgrammeDayStrip } from "./ProgrammeDayStrip";
import { ProgrammeSkeleton } from "./ProgrammeSkeleton";
import { ProgrammeToast } from "./ProgrammeToast";
import { ProgrammeWhatsApp } from "./ProgrammeWhatsApp";
import { usePeut } from "./AccesProvider";
import { SeanceCard } from "./SeanceCard";
import { V3_SCOPE_LIBRE, v3PeutModifierSeance, v3PeutSupprimerSeance, type V3CoachScope } from "@/v3/lib/coach-scope";
import { SeanceForm, type V3SeanceDraft, type V3SeanceSaved } from "./SeanceForm";
import { V3Empty } from "./V3Empty";

type Props = {
  date: string;
  canEdit: boolean;
  canAddPersonnes?: boolean;
  load: V3ProgrammeLoad;
  basePath?: string;
  /** Compte coach : ne gère que ses propres séances. */
  scope?: V3CoachScope;
};

type FormState = {
  editing: V3SeanceView | null;
  defaultDate: string;
  defaultHeure: string;
  contextKey: string;
  seed?: Partial<V3SeanceDraft> | null;
};

type ToastState = {
  message: string;
  undoId?: string | null;
};

export function ProgrammeWeek({
  date,
  canEdit,
  canAddPersonnes = false,
  load,
  basePath = "/v3/programme",
  scope = V3_SCOPE_LIBRE,
}: Props) {
  const router = useRouter();
  const coachRestreint = scope.restreintModif;
  const peutPartager = usePeut("programme", "exporter");
  const pathname = usePathname();
  const today = v3TodayISO();
  const initialDays = v3WeekDates(date);
  const initialSelected = initialDays.includes(date)
    ? date
    : initialDays.includes(today)
      ? today
      : initialDays[0]!;

  const [weekDate, setWeekDate] = useState(date);
  const [loadState, setLoadState] = useState(load);
  const [selectedDay, setSelectedDay] = useState(initialSelected);
  const [loadingWeek, setLoadingWeek] = useState(false);
  const [form, setForm] = useState<FormState | null>(null);
  const [drafts, setDrafts] = useState<Record<string, V3SeanceDraft>>({});
  const [menuSeance, setMenuSeance] = useState<V3SeanceView | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [dupDayOpen, setDupDayOpen] = useState(false);
  const [dupTargets, setDupTargets] = useState<string[]>([]);
  const [copyWeekOpen, setCopyWeekOpen] = useState(false);
  const [copyPreview, setCopyPreview] = useState<V3ProgrammeLoad | null>(null);
  const [copyPreviewLoading, setCopyPreviewLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [notifierPublier, setNotifierPublier] = useState(true);
  const [publishOpen, setPublishOpen] = useState(false);
  const [notifierDelete, setNotifierDelete] = useState(true);
  const [lecture, setLecture] = useState<V3LectureProgramme | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [lastCoachId, setLastCoachId] = useState<string | null>(v3DernierCoachId(load.seances));
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  const toastTimer = useRef<number | null>(null);
  const ignorePropSync = useRef(false);

  const days = v3WeekDates(weekDate);
  const currentWeek = v3WeekDates(today)[0] === days[0];
  const semainePubliee = loadState.programme?.statut === "publie";
  const programmeId = loadState.programme?.id ?? null;

  const byDay = useMemo(() => {
    const map = new Map<string, V3SeanceView[]>();
    for (const s of loadState.seances) {
      const list = map.get(s.dateSeance) ?? [];
      list.push(s);
      map.set(s.dateSeance, list);
    }
    return map;
  }, [loadState.seances]);

  const groupesRecents = useMemo(
    () => v3MergeGroupes(loadState.groupesRecents ?? [], v3GroupesDepuisSeances(loadState.seances)),
    [loadState.groupesRecents, loadState.seances]
  );

  const replaceUrl = useCallback(
    (nextDate: string) => {
      const href = `${pathname || basePath}?date=${nextDate}`;
      router.replace(href, { scroll: false });
    },
    [basePath, pathname, router]
  );

  const reloadLecture = useCallback(async () => {
    if (!canEdit || !semainePubliee || !programmeId) {
      setLecture(null);
      return;
    }
    const result = await loadLectureProgrammeAction(programmeId);
    if (result.error) console.error("[v3] loadLectureProgrammeAction:", result.error);
    setLecture(result);
  }, [canEdit, semainePubliee, programmeId]);

  useEffect(() => {
    void reloadLecture();
  }, [reloadLecture, loadState.seances]);

  useLayoutEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    if (ignorePropSync.current) {
      ignorePropSync.current = false;
      return;
    }
    setLoadState(load);
    setLastCoachId(v3DernierCoachId(load.seances));
  }, [load]);

  useEffect(() => {
    const weekDays = v3WeekDates(weekDate);
    if (!weekDays.includes(selectedDay)) {
      setSelectedDay(weekDays.includes(today) ? today : weekDays[0]!);
    }
  }, [weekDate, selectedDay, today]);

  useEffect(() => {
    if (!canEdit || !semainePubliee) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      console.error("[v3] ProgrammeWeek suivi: client Supabase navigateur indisponible.");
      return;
    }
    const channel = supabase
      .channel(`app-notifications-suivi-${programmeId ?? "none"}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "app_notifications" },
        () => {
          void reloadLecture();
        }
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("[v3] ProgrammeWeek suivi realtime:", status);
        }
      });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [canEdit, semainePubliee, programmeId, reloadLecture]);

  useEffect(() => {
    if (!toast) return;
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 5000);
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, [toast]);

  const goDay = useCallback(
    (day: string) => {
      const weekDays = v3WeekDates(weekDate);
      if (!weekDays.includes(day)) return;
      setSelectedDay(day);
      replaceUrl(day);
    },
    [replaceUrl, weekDate]
  );

  const goWeek = useCallback(
    async (nextDate: string, preferDay?: string) => {
      const nextDays = v3WeekDates(nextDate);
      const sameWeek = nextDays[0] === days[0];
      const day =
        preferDay && nextDays.includes(preferDay)
          ? preferDay
          : nextDays.includes(today)
            ? today
            : nextDays[Math.max(0, days.indexOf(selectedDay))] ?? nextDays[0]!;
      setSelectedDay(day);
      if (sameWeek) {
        setWeekDate(nextDate);
        replaceUrl(day);
        return;
      }
      setLoadingWeek(true);
      ignorePropSync.current = true;
      try {
        const nextLoad = await chargerSemaineProgrammeAction(nextDays[0]!);
        setLoadState(nextLoad);
        setLastCoachId(v3DernierCoachId(nextLoad.seances));
        setWeekDate(nextDays[0]!);
        replaceUrl(day);
      } catch (error) {
        console.error("[v3] chargerSemaineProgrammeAction:", error);
        ignorePropSync.current = false;
        setMessage("Impossible de charger cette semaine.");
      } finally {
        setLoadingWeek(false);
      }
    },
    [days, replaceUrl, selectedDay, today]
  );

  const shiftDay = useCallback(
    (delta: number) => {
      const idx = days.indexOf(selectedDay);
      const nextIdx = idx + delta;
      if (nextIdx >= 0 && nextIdx < 7) {
        goDay(days[nextIdx]!);
        return;
      }
      const nextWeek = v3ShiftWeek(days[0]!, delta > 0 ? 1 : -1);
      const nextDays = v3WeekDates(nextWeek);
      void goWeek(nextWeek, delta > 0 ? nextDays[0] : nextDays[6]);
    },
    [days, goDay, goWeek, selectedDay]
  );

  function openNew(day: string, heure?: string) {
    if (!canEdit) return;
    const start = heure ?? v3DebutParDefaut(day, loadState.seances, today);
    const contextKey = `new:${day}:${start}`;
    setSelectedDay(day);
    setForm({
      editing: null,
      defaultDate: day,
      defaultHeure: start,
      contextKey,
    });
    setMenuSeance(null);
  }

  function openEdit(s: V3SeanceView) {
    if (!canEdit) return;
    setForm({
      editing: s,
      defaultDate: s.dateSeance,
      defaultHeure: s.heureDebut,
      contextKey: `edit:${s.id}`,
    });
    setMenuSeance(null);
  }

  async function run(action: () => Promise<{ ok: boolean; error: string | null; warnings?: string[] }>) {
    setPending(true);
    setMessage(null);
    const result = await action();
    setPending(false);
    if (!result.ok) {
      setMessage(result.error);
      return result;
    }
    if (result.warnings?.length) setMessage(result.warnings.join(" "));
    ignorePropSync.current = false;
    router.refresh();
    void reloadLecture();
    return result;
  }

  async function refreshWeek() {
    const nextLoad = await chargerSemaineProgrammeAction(days[0]!);
    setLoadState(nextLoad);
    setLastCoachId(v3DernierCoachId(nextLoad.seances));
  }

  async function onSaved(result: V3SeanceSaved) {
    setDrafts((prev) => {
      if (!form) return prev;
      const next = { ...prev };
      delete next[form.contextKey];
      return next;
    });
    if (result.coachId) setLastCoachId(result.coachId);
    await refreshWeek();
    router.refresh();
    void reloadLecture();
    if (result.warnings.length) setMessage(result.warnings.join(" "));
    setToast({
      message: result.created ? "Séance ajoutée ✓" : "Séance mise à jour ✓",
      undoId: result.created ? result.id : null,
    });
    if (!result.continueNew) {
      setForm(null);
      return;
    }
    const nextStart = result.heureFin;
    setForm({
      editing: null,
      defaultDate: form?.defaultDate ?? selectedDay,
      defaultHeure: nextStart,
      contextKey: `new:${form?.defaultDate ?? selectedDay}:${nextStart}`,
      seed: {
        joueurIds: result.joueurIds,
        coachId: result.coachId,
        axeId: result.axeId,
        heureDebut: nextStart,
      },
    });
  }

  async function undoCreate() {
    if (!toast?.undoId) return;
    const id = toast.undoId;
    setToast(null);
    await run(() => supprimerSeanceAction(id));
    await refreshWeek();
  }

  async function duplicateSeance(s: V3SeanceView) {
    setMenuSeance(null);
    setForm({
      editing: null,
      defaultDate: s.dateSeance,
      defaultHeure: v3DebutParDefaut(s.dateSeance, loadState.seances, today),
      contextKey: `dup:${s.id}`,
      seed: {
        dateSeance: s.dateSeance,
        heureDebut: s.heureDebut,
        heureFin: v3FinDepuisDuree(s.heureDebut, s.dureeMinutes),
        axeId: s.axeId,
        axe2Id: s.axe2Id ?? "",
        joueurIds: s.joueurs.map((j) => j.id),
        coachId: s.coachId ?? "",
        coach2Id: s.coach2Id ?? "",
        terrainId: s.terrainId ?? "",
        lieu: s.lieu ?? "",
        note: s.note ?? "",
      },
    });
  }

  async function moveSeance(target: string) {
    if (!menuSeance) return;
    const s = menuSeance;
    setMoveOpen(false);
    setMenuSeance(null);
    await run(() =>
      saveSeanceAction({
        id: s.id,
        weekDate: target,
        dateSeance: target,
        heureDebut: s.heureDebut,
        dureeMinutes: s.dureeMinutes,
        axeId: s.axeId,
        axe2Id: s.axe2Id,
        joueurIds: s.joueurs.map((j) => j.id),
        coachId: s.coachId,
        terrainId: s.terrainId,
        lieu: s.lieu,
        note: s.note,
        notifier: semainePubliee ? notifierDelete : false,
      })
    );
    await refreshWeek();
    if (!v3WeekDates(weekDate).includes(target)) {
      await goWeek(target, target);
    } else {
      goDay(target);
    }
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (v3TypingTarget(e.target) || form || menuSeance || dupDayOpen || copyWeekOpen || moveOpen || publishOpen) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (e.shiftKey) void goWeek(v3ShiftWeek(days[0]!, -1));
        else shiftDay(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (e.shiftKey) void goWeek(v3ShiftWeek(days[0]!, 1));
        else shiftDay(1);
      } else if (e.key === "t" || e.key === "T") {
        e.preventDefault();
        void goWeek(today, today);
      } else if ((e.key === "n" || e.key === "N") && canEdit) {
        e.preventDefault();
        openNew(selectedDay);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canEdit, copyWeekOpen, days, dupDayOpen, form, goWeek, menuSeance, moveOpen, publishOpen, selectedDay, shiftDay, today]);

  async function openCopyWeek() {
    setCopyWeekOpen(true);
    setCopyPreviewLoading(true);
    const prev = v3ShiftWeek(days[0]!, -1);
    const preview = await chargerSemaineProgrammeAction(prev);
    setCopyPreview(preview);
    setCopyPreviewLoading(false);
  }

  if (!loadState.ready && !loadingWeek) {
    return (
      <V3Empty
        title="Données programme indisponibles"
        text={loadState.error ?? "Impossible de lire app_programmes / app_seances."}
      />
    );
  }

  const suiviSemaine: V3LectureStats | undefined = lecture?.semaine;
  const dayList = v3SeancesDuJour(byDay.get(selectedDay) ?? [], selectedDay);

  return (
    <div className="v3-prog">
      <div className="v3-prog-sticky">
        <div className="v3-prog-nav">
          <button type="button" className="v3-icon-btn" aria-label="Semaine précédente" onClick={() => void goWeek(v3ShiftWeek(days[0]!, -1))}>
            ‹
          </button>
          <p className="v3-prog-title">{v3SemaineBandeau(weekDate)}</p>
          <button type="button" className="v3-icon-btn" aria-label="Semaine suivante" onClick={() => void goWeek(v3ShiftWeek(days[0]!, 1))}>
            ›
          </button>
          <span className={`v3-status-pill${semainePubliee ? " is-pub" : ""}`}>
            {semainePubliee ? "Publiée" : "Brouillon"}
          </span>
          {canEdit && !coachRestreint && !semainePubliee ? (
            <button type="button" className="v3-btn v3-btn-primary v3-btn-publish" onClick={() => setPublishOpen(true)}>
              Publier
            </button>
          ) : null}
        </div>
        {!currentWeek ? (
          <button type="button" className="v3-today-link" onClick={() => void goWeek(today, today)}>
            Aujourd&apos;hui
          </button>
        ) : null}
        <ProgrammeDayStrip
          days={days}
          selectedDay={selectedDay}
          seances={loadState.seances}
          canEdit={canEdit}
          onSelect={goDay}
          onAdd={(day) => openNew(day)}
        />
      </div>

      {message && <p className="v3-notice">{message}</p>}

      {canEdit && semainePubliee && programmeId ? (
        <LectureSuivi
          stats={suiviSemaine}
          cible="semaine"
          programmeId={programmeId}
          onRelance={(warnings) => {
            if (warnings.length) setMessage(warnings.join(" "));
            void reloadLecture();
          }}
        />
      ) : null}

      {canEdit && !coachRestreint ? (
        <div className="v3-copy-row">
          <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => { setDupTargets([]); setDupDayOpen(true); }}>
            Dupliquer ce jour vers…
          </button>
          <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => void openCopyWeek()}>
            Copier la semaine précédente
          </button>
          {peutPartager ? <ProgrammeWhatsApp jour={selectedDay} semaine={days} seances={loadState.seances} /> : null}
        </div>
      ) : null}

      {loadingWeek ? (
        <ProgrammeSkeleton />
      ) : (
        <div
          className="v3-dayview"
          onTouchStart={(e) => {
            const t = e.changedTouches[0];
            if (t) swipeRef.current = { x: t.clientX, y: t.clientY };
          }}
          onTouchEnd={(e) => {
            const start = swipeRef.current;
            const t = e.changedTouches[0];
            swipeRef.current = null;
            if (!start || !t) return;
            const dx = t.clientX - start.x;
            const dy = t.clientY - start.y;
            if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
            shiftDay(dx < 0 ? 1 : -1);
          }}
        >
          {dayList.length === 0 ? (
            <p className="v3-day-empty">
              {canEdit ? "Aucune séance — touche + pour ajouter" : "Aucune séance"}
            </p>
          ) : (
            dayList.map((s) => (
              <SeanceCard
                key={s.id}
                s={s}
                canEdit={canEdit && v3PeutModifierSeance(scope, s)}
                onOpen={canEdit && v3PeutModifierSeance(scope, s) ? () => openEdit(s) : undefined}
                onMenu={canEdit && v3PeutModifierSeance(scope, s) ? () => setMenuSeance(s) : undefined}
                suivi={
                  canEdit && semainePubliee && programmeId ? (
                    <LectureSuivi
                      stats={lecture?.seances[s.id]}
                      cible="seance"
                      programmeId={programmeId}
                      seanceId={s.id}
                      compact
                      onRelance={(warnings) => {
                        if (warnings.length) setMessage(warnings.join(" "));
                        void reloadLecture();
                      }}
                    />
                  ) : null
                }
              />
            ))
          )}
        </div>
      )}

      {publishOpen && canEdit && !semainePubliee ? (
        <div className="v3-panel-backdrop" onClick={() => setPublishOpen(false)}>
          <div className="v3-sheet v3-publish-sheet" onClick={(e) => e.stopPropagation()}>
            <p className="v3-h1">Publier la semaine ?</p>
            <label className="v3-check">
              <input
                type="checkbox"
                checked={notifierPublier}
                onChange={(e) => setNotifierPublier(e.target.checked)}
              />
              Notifier les joueurs
            </label>
            <button
              type="button"
              className="v3-btn v3-btn-primary"
              disabled={pending}
              onClick={() =>
                void run(async () => {
                  const result = await publierSemaineAction(weekDate, notifierPublier);
                  if (result.ok) setPublishOpen(false);
                  return result;
                })
              }
            >
              Publier
            </button>
          </div>
        </div>
      ) : null}

      {form && canEdit ? (
        <SeanceForm
          key={weekDate}
          weekDate={weekDate}
          days={days}
          axes={loadState.axes}
          joueurs={loadState.joueurs}
          coachs={loadState.coachs}
          initial={form.editing}
          defaultDate={form.defaultDate}
          defaultHeure={form.defaultHeure}
          lastCoachId={scope.coachId ?? lastCoachId}
          coachVerrouilleId={scope.restreintModif ? scope.coachId : null}
          maxJoueursTerrain={scope.restreintModif ? 4 : null}
          groupesRecents={groupesRecents}
          draft={drafts[form.contextKey] ?? (form.seed ? ({
            dateSeance: form.defaultDate,
            heureDebut: form.defaultHeure,
            heureFin: form.seed.heureFin || "",
            axeId: form.seed.axeId ?? "",
            axe2Id: form.seed.axe2Id ?? "",
            joueurIds: form.seed.joueurIds ?? [],
            coachId: form.seed.coachId ?? "",
            coach2Id: form.seed.coach2Id ?? "",
            terrainId: form.seed.terrainId ?? "",
            lieuPhysiqueId: form.seed.lieuPhysiqueId ?? "",
            lieu: form.seed.lieu ?? "",
            autreActivite: form.seed.autreActivite ?? false,
            note: form.seed.note ?? "",
            kineAutre: form.seed.kineAutre ?? false,
            notifier: true,
          } as V3SeanceDraft) : null)}
          semainePubliee={semainePubliee}
          canAddPersonnes={canAddPersonnes}
          onDraft={(draft) => setDrafts((prev) => ({ ...prev, [form.contextKey]: draft }))}
          onClose={() => setForm(null)}
          onSaved={(result) => void onSaved(result)}
        />
      ) : null}

      {menuSeance && canEdit ? (
        <div className="v3-panel-backdrop" onClick={() => { setMenuSeance(null); setMoveOpen(false); }}>
          <div className="v3-sheet" onClick={(e) => e.stopPropagation()}>
            <p className="v3-h1">{v3CreneauAffiche(menuSeance.heureDebut, menuSeance.dureeMinutes)}</p>
            {!moveOpen ? (
              <div className="v3-sheet-actions">
                <button type="button" className="v3-btn v3-btn-ghost" onClick={() => void duplicateSeance(menuSeance)}>
                  Dupliquer
                </button>
                <button type="button" className="v3-btn v3-btn-ghost" onClick={() => setMoveOpen(true)}>
                  Déplacer à un autre jour
                </button>
                {semainePubliee ? (
                  <label className="v3-check">
                    <input type="checkbox" checked={notifierDelete} onChange={(e) => setNotifierDelete(e.target.checked)} />
                    Notifier les joueurs
                  </label>
                ) : null}
                {semainePubliee && v3PeutSupprimerSeance(scope, menuSeance) ? (
                  <button
                    type="button"
                    className="v3-btn v3-btn-danger"
                    disabled={pending}
                    onClick={() =>
                      void run(async () => {
                        const result = await deleteSeanceAction(menuSeance.id, notifierDelete);
                        if (result.ok) {
                          setMenuSeance(null);
                          await refreshWeek();
                        }
                        return result;
                      })
                    }
                  >
                    Annuler la séance
                  </button>
                ) : null}
                {v3PeutSupprimerSeance(scope, menuSeance) ? (
                <button
                  type="button"
                  className="v3-btn v3-btn-danger"
                  disabled={pending}
                  onClick={() =>
                    void run(async () => {
                      const result = await supprimerSeanceAction(menuSeance.id);
                      if (result.ok) {
                        setMenuSeance(null);
                        await refreshWeek();
                      }
                      return result;
                    })
                  }
                >
                  Supprimer
                </button>
                ) : null}
                <button type="button" className="v3-btn v3-btn-ghost" onClick={() => setMenuSeance(null)}>
                  Fermer
                </button>
              </div>
            ) : (
              <div className="v3-sheet-actions">
                <p className="v3-lead">Choisir le jour</p>
                <input
                  className="v3-input"
                  type="date"
                  defaultValue={menuSeance.dateSeance}
                  onChange={(e) => {
                    if (e.target.value) void moveSeance(e.target.value);
                  }}
                />
                <div className="v3-chips">
                  {days.map((d) => (
                    <button key={d} type="button" className="v3-chip" onClick={() => void moveSeance(d)}>
                      {v3FormatJourLong(d)}
                    </button>
                  ))}
                </div>
                <button type="button" className="v3-btn v3-btn-ghost" onClick={() => setMoveOpen(false)}>
                  Retour
                </button>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {dupDayOpen && canEdit ? (
        <div className="v3-panel-backdrop" onClick={() => setDupDayOpen(false)}>
          <div className="v3-sheet" onClick={(e) => e.stopPropagation()}>
            <h2 className="v3-h1">Dupliquer {v3FormatJourLong(selectedDay)}</h2>
            <p className="v3-lead">
              {(byDay.get(selectedDay) ?? []).filter((s) => !s.annulee).length} séance(s) seront copiées.
            </p>
            {days
              .filter((d) => d !== selectedDay)
              .map((d) => (
                <label key={d} className="v3-check">
                  <input
                    type="checkbox"
                    checked={dupTargets.includes(d)}
                    onChange={(e) =>
                      setDupTargets((prev) => (e.target.checked ? [...prev, d] : prev.filter((x) => x !== d)))
                    }
                  />
                  {v3FormatJourLong(d)}
                </label>
              ))}
            <button
              type="button"
              className="v3-btn v3-btn-primary"
              disabled={pending || dupTargets.length === 0}
              onClick={() =>
                void run(async () => {
                  const result = await dupliquerJourVersJoursAction({
                    sourceDate: selectedDay,
                    targetDates: dupTargets,
                    weekDate,
                  });
                  if (result.ok) {
                    setDupDayOpen(false);
                    await refreshWeek();
                    setToast({ message: "Jour dupliqué ✓" });
                  }
                  return result;
                })
              }
            >
              Confirmer la duplication
            </button>
            <button type="button" className="v3-btn v3-btn-ghost" onClick={() => setDupDayOpen(false)}>
              Annuler
            </button>
          </div>
        </div>
      ) : null}

      {copyWeekOpen && canEdit ? (
        <div className="v3-panel-backdrop" onClick={() => setCopyWeekOpen(false)}>
          <div className="v3-sheet" onClick={(e) => e.stopPropagation()}>
            <h2 className="v3-h1">Copier la semaine précédente</h2>
            {copyPreviewLoading ? (
              <ProgrammeSkeleton />
            ) : (
              <>
                <p className="v3-lead">
                  {copyPreview?.seances.filter((s) => !s.annulee).length ?? 0} séance(s) à copier.
                </p>
                <ul className="v3-preview-list">
                  {v3WeekDates(v3ShiftWeek(days[0]!, -1)).map((d, i) => {
                    const list = (copyPreview?.seances ?? []).filter((s) => s.dateSeance === d && !s.annulee);
                    return (
                      <li key={d}>
                        {v3FormatJourLong(days[i]!)} ← {list.length} séance(s)
                      </li>
                    );
                  })}
                </ul>
                <button
                  type="button"
                  className="v3-btn v3-btn-primary"
                  disabled={pending || !(copyPreview?.seances.filter((s) => !s.annulee).length)}
                  onClick={() =>
                    void run(async () => {
                      const result = await copierSemainePrecedenteAction(weekDate);
                      if (result.ok) {
                        setCopyWeekOpen(false);
                        await refreshWeek();
                        setToast({ message: "Semaine copiée ✓" });
                      }
                      return result;
                    })
                  }
                >
                  Confirmer la copie
                </button>
              </>
            )}
            <button type="button" className="v3-btn v3-btn-ghost" onClick={() => setCopyWeekOpen(false)}>
              Annuler
            </button>
          </div>
        </div>
      ) : null}

      {toast ? (
        <ProgrammeToast
          message={toast.message}
          onUndo={toast.undoId ? () => void undoCreate() : undefined}
          onClose={() => setToast(null)}
        />
      ) : null}
    </div>
  );
}
