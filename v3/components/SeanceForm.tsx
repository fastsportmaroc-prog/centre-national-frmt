"use client";

import { useEffect, useMemo, useState } from "react";
import { V3_CATEGORIES_AGE } from "@/v3/lib/catalogue";
import { ajouterCoachAction, ajouterJoueurAction } from "@/v3/lib/catalogue-actions";
import {
  v3DureeMinutes,
  v3FinDepuisDuree,
  v3HeureInput,
  v3NomComplet,
  v3NomCourt,
  v3WeekDates,
} from "@/v3/lib/format";
import {
  V3_INFRA,
  V3_LIEU_AUTRE,
  V3_LIEU_SOINS,
  V3_LIEU_SOINS_ID,
  V3_LIEUX_PHYSIQUE,
  v3AxeEstKine,
  v3AxeEstPhysique,
  v3AxeEstTennis,
  v3EstCourtTennis,
  v3EstKinePersonne,
  v3EstLieuPhysique,
} from "@/v3/lib/lieux";
import type { V3AxeRow, V3GroupeRecent, V3Personne, V3SeanceView } from "@/v3/lib/programme-types";
import {
  checkConflitsSeanceAction,
  listTerrainsLibresAction,
  saveSeanceAction,
  type V3TerrainLibre,
} from "@/v3/lib/programme-actions";

export type V3SeanceDraft = {
  dateSeance: string;
  heureDebut: string;
  heureFin: string;
  axeId: string;
  axe2Id: string;
  joueurIds: string[];
  coachId: string;
  coach2Id?: string;
  terrainId: string;
  lieuPhysiqueId: string;
  lieu: string;
  autreActivite: boolean;
  note: string;
  kineAutre: boolean;
  notifier: boolean;
};

type GroupeTerrain = { terrainId: string; joueurIds: string[]; coachId: string; coach2Id: string };

export type V3SeanceSaved = {
  warnings: string[];
  id: string | null;
  created: boolean;
  continueNew: boolean;
  heureFin: string;
  joueurIds: string[];
  coachId: string;
  axeId: string;
};

type Props = {
  weekDate: string;
  days: string[];
  axes: V3AxeRow[];
  joueurs: V3Personne[];
  coachs: V3Personne[];
  initial: V3SeanceView | null;
  defaultDate: string;
  defaultHeure?: string;
  lastCoachId?: string | null;
  /** Compte coach : son nom est reporté automatiquement et ne peut pas être remplacé. */
  coachVerrouilleId?: string | null;
  /** Capacité maximale de joueurs par terrain de tennis (compte coach). */
  maxJoueursTerrain?: number | null;
  /** Terrain pré-sélectionné (création depuis un créneau libre). */
  defaultTerrainId?: string | null;
  groupesRecents?: V3GroupeRecent[];
  draft?: V3SeanceDraft | null;
  semainePubliee?: boolean;
  canAddPersonnes?: boolean;
  onClose: () => void;
  onDraft?: (draft: V3SeanceDraft) => void;
  onSaved: (result: V3SeanceSaved) => void;
};

export function SeanceForm({
  weekDate,
  days,
  axes,
  joueurs,
  coachs,
  initial,
  defaultDate,
  defaultHeure = "09:00",
  lastCoachId = null,
  coachVerrouilleId = null,
  maxJoueursTerrain = null,
  defaultTerrainId = null,
  draft = null,
  semainePubliee = false,
  canAddPersonnes = false,
  onClose,
  onDraft,
  onSaved,
}: Props) {
  const startHeure = v3HeureInput(draft?.heureDebut ?? initial?.heureDebut ?? defaultHeure);
  const [dateSeance, setDateSeance] = useState(draft?.dateSeance ?? initial?.dateSeance ?? defaultDate);
  const [heureDebut, setHeureDebut] = useState(startHeure);
  const [heureFin, setHeureFin] = useState(
    draft?.heureFin ||
      v3FinDepuisDuree(initial?.heureDebut ?? defaultHeure, initial?.dureeMinutes ?? 60)
  );
  const [axeId, setAxeId] = useState(draft?.axeId ?? initial?.axeId ?? axes[0]?.id ?? "");
  const [axe2Id, setAxe2Id] = useState(draft?.axe2Id ?? initial?.axe2Id ?? "");
  const [joueurIds, setJoueurIds] = useState<string[]>(
    draft?.joueurIds ?? initial?.joueurs.map((j) => j.id) ?? []
  );
  const [coachId, setCoachId] = useState(draft?.coachId ?? initial?.coachId ?? coachVerrouilleId ?? lastCoachId ?? "");
  const [coach2Id, setCoach2Id] = useState(draft?.coach2Id ?? initial?.coach2Id ?? "");
  const [terrainId, setTerrainId] = useState(draft?.terrainId ?? initial?.terrainId ?? defaultTerrainId ?? "");
  const [lieuPhysiqueId, setLieuPhysiqueId] = useState(
    draft?.lieuPhysiqueId ??
      (initial?.terrainId && v3EstLieuPhysique(initial.terrainId) ? initial.terrainId : "")
  );
  const [lieu, setLieu] = useState(
    draft?.lieu ?? (initial?.terrainId && v3EstLieuPhysique(initial.terrainId) ? "" : initial?.lieu ?? "")
  );
  const [autreActivite, setAutreActivite] = useState(
    draft?.autreActivite ??
      Boolean(initial && !v3EstLieuPhysique(initial.terrainId) && (initial.lieu || !initial.terrainId))
  );
  const [note, setNote] = useState(draft?.note ?? initial?.note ?? "");
  const [libres, setLibres] = useState<V3TerrainLibre[]>([]);
  const [terrainsLoading, setTerrainsLoading] = useState(true);
  const [kineAutre, setKineAutre] = useState(
    draft?.kineAutre ?? Boolean(initial?.lieu && initial.lieu !== V3_LIEU_SOINS)
  );
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [query, setQuery] = useState("");
  const [playersOpen, setPlayersOpen] = useState(false);
  const [notifier, setNotifier] = useState(draft?.notifier ?? true);
  const [joueursListe, setJoueursListe] = useState(joueurs);
  const [coachsListe, setCoachsListe] = useState(coachs);
  const [ajoutJoueurOpen, setAjoutJoueurOpen] = useState(false);
  const [ajoutCoachOpen, setAjoutCoachOpen] = useState(false);
  const [nouveauJoueur, setNouveauJoueur] = useState({
    prenom: "",
    nom: "",
    email: "",
    categorieAge: "U14",
    sexe: "M",
  });
  const [nouveauCoach, setNouveauCoach] = useState({ prenom: "", nom: "", email: "" });
  const [ajoutPending, setAjoutPending] = useState(false);
  const [conflitCourt, setConflitCourt] = useState<string | null>(null);
  const [conflitJoueurs, setConflitJoueurs] = useState<string | null>(null);
  const [defaultsApplied, setDefaultsApplied] = useState(Boolean(initial));
  // Tennis : répartir les joueurs sur plusieurs terrains (création uniquement, choix manuel).
  const [multi, setMulti] = useState(false);
  const [groupes, setGroupes] = useState<GroupeTerrain[]>([]);
  const [conflitsGroupes, setConflitsGroupes] = useState<(string | null)[]>([]);

  const dureeMinutes = v3DureeMinutes(heureDebut, heureFin);
  const axe = axes.find((a) => a.id === axeId);
  const axe2 = axes.find((a) => a.id === axe2Id);
  const tennis =
    v3AxeEstTennis(axe?.cle, axe?.lieu_requis) || v3AxeEstTennis(axe2?.cle, axe2?.lieu_requis);
  const physique =
    v3AxeEstPhysique(axe?.cle, axe?.nom) || v3AxeEstPhysique(axe2?.cle, axe2?.nom);
  const kine = v3AxeEstKine(axe?.cle, axe?.nom) || v3AxeEstKine(axe2?.cle, axe2?.nom);

  function snapshot(): V3SeanceDraft {
    return {
      dateSeance,
      heureDebut,
      heureFin,
      axeId,
      axe2Id,
      joueurIds,
      coachId,
      coach2Id,
      terrainId,
      lieuPhysiqueId,
      lieu,
      autreActivite,
      note,
      kineAutre,
      notifier,
    };
  }

  function closeKeepDraft() {
    onDraft?.(snapshot());
    onClose();
  }

  useEffect(() => {
    const weekDays = v3WeekDates(weekDate);
    if (!weekDays.includes(dateSeance)) {
      const fallback = weekDays.includes(defaultDate) ? defaultDate : weekDays[0]!;
      setDateSeance(fallback);
    }
  }, [weekDate, dateSeance, defaultDate]);

  useEffect(() => {
    setJoueursListe(joueurs);
  }, [joueurs]);

  useEffect(() => {
    setCoachsListe(coachs);
  }, [coachs]);

  const kineCoach = useMemo(
    () => coachsListe.find((c) => v3EstKinePersonne(c.prenom, c.nom)) ?? null,
    [coachsListe]
  );
  const kinePrincipal = v3AxeEstKine(axe?.cle, axe?.nom);

  // Axe Kiné & soins : le kiné du Centre est affecté automatiquement.
  useEffect(() => {
    if (initial || !kinePrincipal || !kineCoach) return;
    setCoachId(kineCoach.id);
  }, [initial, kinePrincipal, kineCoach]);

  useEffect(() => {
    if (defaultsApplied || initial) return;
    if (physique && !lieuPhysiqueId && !autreActivite) {
      setLieuPhysiqueId(V3_INFRA.SALLE_FITNESS);
    }
    if (kine && !kineAutre && !lieu) {
      setLieu(V3_LIEU_SOINS);
    }
  }, [defaultsApplied, initial, physique, kine, lieuPhysiqueId, autreActivite, kineAutre, lieu]);

  useEffect(() => {
    if (!tennis) {
      setLibres([]);
      setTerrainsLoading(false);
      return;
    }
    if (!dureeMinutes) {
      setLibres([]);
      setTerrainsLoading(false);
      return;
    }
    let cancelled = false;
    setTerrainsLoading(true);
    void listTerrainsLibresAction({
      dateSeance,
      heureDebut,
      dureeMinutes,
      excludeSeanceId: initial?.id ?? null,
    })
      .then((res) => {
        if (cancelled) return;
        const courts = res.terrains.filter((t) => v3EstCourtTennis(t.id));
        setLibres(courts);
        if (res.error) {
          console.error("[v3] listTerrainsLibresAction:", res.error);
          setError(res.error);
        }
        if (!initial && !terrainId && courts[0]) {
          setTerrainId(courts[0].id);
          setDefaultsApplied(true);
        }
        if (terrainId && !v3EstCourtTennis(terrainId)) {
          setTerrainId("");
        } else if (
          terrainId &&
          !res.terrains.some((t) => t.id === terrainId) &&
          initial?.terrainId !== terrainId
        ) {
          setTerrainId("");
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error("[v3] listTerrainsLibresAction:", err);
        setLibres([]);
        setError(err instanceof Error ? err.message : "Terrains libres indisponibles.");
      })
      .finally(() => {
        if (!cancelled) setTerrainsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tennis, dateSeance, heureDebut, heureFin, dureeMinutes, initial?.id, axeId, axe2Id]);

  useEffect(() => {
    if (!dureeMinutes || multi) {
      setConflitCourt(null);
      setConflitJoueurs(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void checkConflitsSeanceAction({
        dateSeance,
        heureDebut,
        dureeMinutes,
        terrainId: tennis ? terrainId || null : physique && !autreActivite ? lieuPhysiqueId || null : null,
        joueurIds,
        excludeSeanceId: initial?.id ?? null,
      }).then((res) => {
        if (cancelled) return;
        if (res.error) console.error("[v3] checkConflitsSeanceAction:", res.error);
        setConflitCourt(res.court);
        setConflitJoueurs(res.joueurs);
      });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    dateSeance,
    heureDebut,
    dureeMinutes,
    tennis,
    terrainId,
    physique,
    autreActivite,
    lieuPhysiqueId,
    joueurIds,
    initial?.id,
    multi,
  ]);

  // Mode plusieurs terrains : conflits vérifiés pour chaque terrain.
  const groupesKey = JSON.stringify(groupes.map((g) => [g.terrainId, g.joueurIds]));
  useEffect(() => {
    if (!multi || !dureeMinutes) {
      setConflitsGroupes([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void Promise.all(
        groupes.map((g) =>
          checkConflitsSeanceAction({
            dateSeance,
            heureDebut,
            dureeMinutes,
            terrainId: g.terrainId || null,
            joueurIds: g.joueurIds.filter((id) => joueurIds.includes(id)),
            excludeSeanceId: null,
          }).then((res) => res.court ?? res.joueurs ?? null)
        )
      )
        .then((r) => {
          if (!cancelled) setConflitsGroupes(r);
        })
        .catch(() => {
          if (!cancelled) setConflitsGroupes([]);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multi, dateSeance, heureDebut, dureeMinutes, groupesKey, joueurIds]);

  const filteredJoueurs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return joueursListe;
    return joueursListe.filter((j) => `${j.prenom} ${j.nom}`.toLowerCase().includes(q));
  }, [joueursListe, query]);

  const selectedLabel = joueurIds
    .map((id) => {
      const j = joueursListe.find((p) => p.id === id);
      return j ? v3NomCourt(j.prenom, j.nom) : null;
    })
    .filter(Boolean)
    .join(", ");

  const lieuManquant =
    (tennis && !terrainId) ||
    (!tennis && physique && !autreActivite && !lieuPhysiqueId) ||
    (!tennis && physique && autreActivite && !lieu.trim()) ||
    (kine && kineAutre && !lieu.trim());

  const groupesJoueurs = groupes.map((g) => g.joueurIds.filter((id) => joueurIds.includes(id)));
  const nonRepartis = multi ? joueurIds.filter((id) => !groupesJoueurs.some((l) => l.includes(id))) : [];
  const multiInvalide =
    multi &&
    (groupes.length < 2 ||
      groupes.some((g, i) => !g.terrainId || groupesJoueurs[i]!.length === 0) ||
      new Set(groupes.map((g) => g.terrainId)).size !== groupes.length ||
      nonRepartis.length > 0 ||
      conflitsGroupes.some(Boolean));

  const coachBloque = Boolean(coachVerrouilleId) && (!initial || initial.coachId === coachVerrouilleId);
  const tropDeJoueurs =
    maxJoueursTerrain != null &&
    tennis &&
    (multi ? groupesJoueurs.some((l) => l.length > maxJoueursTerrain) : joueurIds.length > maxJoueursTerrain);

  const invalid =
    tropDeJoueurs ||
    !dureeMinutes ||
    !joueurIds.length ||
    (!multi && (Boolean(conflitCourt) || Boolean(conflitJoueurs) || lieuManquant)) ||
    multiInvalide ||
    pending;

  function nomJoueur(id: string): string {
    const j = joueursListe.find((p) => p.id === id);
    return j ? v3NomCourt(j.prenom, j.nom) : id;
  }

  function activerMulti() {
    const premier = terrainId || libres[0]?.id || "";
    const second = libres.find((t) => t.id !== premier)?.id ?? "";
    setGroupes([
      { terrainId: premier, joueurIds: [...joueurIds], coachId, coach2Id },
      { terrainId: second, joueurIds: [], coachId: "", coach2Id: "" },
    ]);
    setMulti(true);
  }

  function desactiverMulti() {
    const g = groupes[0];
    if (g?.terrainId) setTerrainId(g.terrainId);
    setMulti(false);
    setGroupes([]);
  }

  function majGroupe(i: number, patch: Partial<GroupeTerrain>) {
    setGroupes((prev) => prev.map((g, k) => (k === i ? { ...g, ...patch } : g)));
  }

  // Un joueur est dans un seul terrain : le cocher ici le retire des autres.
  function toggleJoueurGroupe(i: number, id: string) {
    setGroupes((prev) =>
      prev.map((g, k) => {
        if (k === i) {
          return { ...g, joueurIds: g.joueurIds.includes(id) ? g.joueurIds.filter((x) => x !== id) : [...g.joueurIds, id] };
        }
        return { ...g, joueurIds: g.joueurIds.filter((x) => x !== id) };
      })
    );
  }

  function toggleJoueur(id: string) {
    setJoueurIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function onAddJoueur() {
    setAjoutPending(true);
    setError(null);
    const result = await ajouterJoueurAction(nouveauJoueur);
    setAjoutPending(false);
    if (!result.ok || !result.personne) {
      setError(result.error ?? "Ajout joueur impossible.");
      return;
    }
    setJoueursListe((prev) => [...prev, result.personne!]);
    setJoueurIds((prev) => (prev.includes(result.personne!.id) ? prev : [...prev, result.personne!.id]));
    setNouveauJoueur({ prenom: "", nom: "", email: "", categorieAge: "U14", sexe: "M" });
    setAjoutJoueurOpen(false);
  }

  async function onAddCoach() {
    setAjoutPending(true);
    setError(null);
    const result = await ajouterCoachAction(nouveauCoach);
    setAjoutPending(false);
    if (!result.ok || !result.personne) {
      setError(result.error ?? "Ajout coach impossible.");
      return;
    }
    setCoachsListe((prev) => [...prev, result.personne!]);
    setCoachId(result.personne.id);
    setNouveauCoach({ prenom: "", nom: "", email: "" });
    setAjoutCoachOpen(false);
  }

  async function save(continueNew: boolean) {
    if (!dureeMinutes) {
      setError("L’heure de fin doit être après l’heure de début.");
      return;
    }
    setPending(true);
    setError(null);
    if (multi && !initial) {
      const created: string[] = [];
      const allWarnings: string[] = [];
      for (let i = 0; i < groupes.length; i++) {
        const g = groupes[i]!;
        const r = await saveSeanceAction({
          weekDate,
          dateSeance,
          heureDebut,
          heureFin,
          dureeMinutes,
          axeId,
          axe2Id: axe2Id || null,
          joueurIds: groupesJoueurs[i]!,
          coachId: g.coachId || null,
          coach2Id: g.coach2Id && g.coach2Id !== g.coachId ? g.coach2Id : null,
          terrainId: g.terrainId || null,
          lieu: physique ? V3_LIEUX_PHYSIQUE.find((l) => l.id === lieuPhysiqueId)?.nom ?? null : null,
          note: note || null,
          notifier: semainePubliee ? notifier : false,
        });
        allWarnings.push(...r.warnings);
        if (!r.ok) {
          setPending(false);
          setError(
            `${r.error}${created.length ? ` (${created.length} terrain(s) déjà enregistré(s) : vérifie le programme avant de réessayer)` : ""}`
          );
          setWarnings(allWarnings);
          return;
        }
        if (r.id) created.push(r.id);
      }
      setPending(false);
      onSaved({
        warnings: allWarnings,
        id: created[0] ?? null,
        created: true,
        continueNew,
        heureFin,
        joueurIds,
        coachId: groupes[0]?.coachId ?? "",
        axeId,
      });
      if (continueNew) {
        const nextDebut = v3HeureInput(heureFin);
        setHeureDebut(nextDebut);
        setHeureFin(v3MinutesToHeureFrom(nextDebut));
        setNote("");
        setTerrainId("");
        setMulti(false);
        setGroupes([]);
        setDefaultsApplied(false);
      }
      return;
    }
    const result = await saveSeanceAction({
      id: initial?.id,
      weekDate,
      dateSeance,
      heureDebut,
      heureFin,
      dureeMinutes,
      axeId,
      axe2Id: axe2Id || null,
      joueurIds,
      coachId: coachId || null,
      coach2Id: coach2Id && coach2Id !== coachId ? coach2Id : null,
      terrainId: tennis ? terrainId || null : physique && !autreActivite ? lieuPhysiqueId || null : null,
      lieu: tennis
        ? physique
          ? autreActivite
            ? lieu || null
            : V3_LIEUX_PHYSIQUE.find((l) => l.id === lieuPhysiqueId)?.nom ?? null
          : kine
            ? kineAutre
              ? lieu || null
              : V3_LIEU_SOINS
            : null
        : physique
          ? autreActivite
            ? lieu || null
            : V3_LIEUX_PHYSIQUE.find((l) => l.id === lieuPhysiqueId)?.nom ?? null
          : kine
            ? kineAutre
              ? lieu || null
              : V3_LIEU_SOINS
            : lieu || null,
      note: note || null,
      notifier: semainePubliee ? notifier : false,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      setWarnings(result.warnings);
      return;
    }
    onSaved({
      warnings: result.warnings,
      id: result.id ?? initial?.id ?? null,
      created: !initial,
      continueNew,
      heureFin,
      joueurIds,
      coachId,
      axeId,
    });
    if (continueNew) {
      const nextDebut = v3HeureInput(heureFin);
      setHeureDebut(nextDebut);
      setHeureFin(v3MinutesToHeureFrom(nextDebut));
      setNote("");
      setTerrainId("");
      setDefaultsApplied(false);
    }
  }

  return (
    <div className="v3-panel-backdrop" role="dialog" aria-modal="true" onClick={closeKeepDraft}>
      <form
        className="v3-panel"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid) void save(false);
        }}
      >
        <div className="v3-modal-head">
          <h2 className="v3-h1">{initial ? "Modifier la séance" : "Nouvelle séance"}</h2>
          <button type="button" className="v3-btn v3-btn-ghost" onClick={closeKeepDraft}>
            Fermer
          </button>
        </div>

        {error && <p className="v3-field-error">{error}</p>}
        {warnings.map((w) => (
          <p key={w} className="v3-notice">
            {w}
          </p>
        ))}

        <p className="v3-label mb-0">Axe</p>
        <div className="v3-axe-grid">
          {axes.map((a) => (
            <button
              key={a.id}
              type="button"
              className="v3-axe-btn"
              data-active={a.id === axeId ? "true" : "false"}
              style={{
                background: a.id === axeId ? a.couleur : "#fff",
                color: a.id === axeId ? "#fff" : undefined,
                borderColor: a.couleur,
              }}
              onClick={() => {
                setAxeId(a.id);
                if (axe2Id === a.id) setAxe2Id("");
              }}
            >
              <span>{a.emoji}</span>
              {a.nom}
            </button>
          ))}
        </div>

        <label className="v3-label">
          2e axe (optionnel)
          <select className="v3-input" value={axe2Id} onChange={(e) => setAxe2Id(e.target.value)}>
            <option value="">Aucun</option>
            {axes
              .filter((a) => a.id !== axeId)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.emoji} {a.nom}
                </option>
              ))}
          </select>
        </label>

        <label className="v3-label">
          Date
          <select className="v3-input" value={dateSeance} onChange={(e) => setDateSeance(e.target.value)}>
            {days.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>

        <div className="v3-row">
          <label className="v3-label">
            Début
            <input
              className="v3-input"
              type="time"
              step={60}
              value={heureDebut}
              onChange={(e) => setHeureDebut(v3HeureInput(e.target.value))}
              required
            />
          </label>
          <label className="v3-label">
            Fin
            <input
              className="v3-input"
              type="time"
              step={60}
              value={heureFin}
              onChange={(e) => setHeureFin(v3HeureInput(e.target.value))}
              required
            />
          </label>
        </div>
        {!dureeMinutes ? (
          <p className="v3-field-error">L’heure de fin doit être après l’heure de début.</p>
        ) : null}

        <div className="v3-list-head">
          <p className="v3-label mb-0">Joueurs</p>
          {canAddPersonnes ? (
            <button
              type="button"
              className="v3-btn v3-btn-ghost"
              onClick={() => setAjoutJoueurOpen((v) => !v)}
            >
              + Ajouter joueur
            </button>
          ) : null}
        </div>
        <button
          type="button"
          className="v3-input v3-player-toggle"
          onClick={() => setPlayersOpen((v) => !v)}
        >
          {selectedLabel || "Choisir les joueurs"}
        </button>
        {playersOpen ? (
          <div className="v3-player-drop">
            <input
              className="v3-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un joueur"
            />
            <div className="v3-player-list">
              {joueursListe.length === 0 && (
                <p className="v3-lead mb-0">Aucun joueur chargé depuis public.joueurs.</p>
              )}
              {filteredJoueurs.map((j) => (
                <label key={j.id} className="v3-player">
                  <input
                    type="checkbox"
                    checked={joueurIds.includes(j.id)}
                    onChange={() => toggleJoueur(j.id)}
                  />
                  {v3NomComplet(j.prenom, j.nom)}
                </label>
              ))}
            </div>
          </div>
        ) : null}
        {!joueurIds.length ? <p className="v3-field-error">Choisis au moins un joueur.</p> : null}
        {conflitJoueurs ? <p className="v3-field-error">{conflitJoueurs}</p> : null}

        {canAddPersonnes && ajoutJoueurOpen ? (
          <div className="v3-mini-form">
            <input
              className="v3-input"
              placeholder="Prénom"
              value={nouveauJoueur.prenom}
              onChange={(e) => setNouveauJoueur((p) => ({ ...p, prenom: e.target.value }))}
            />
            <input
              className="v3-input"
              placeholder="Nom"
              value={nouveauJoueur.nom}
              onChange={(e) => setNouveauJoueur((p) => ({ ...p, nom: e.target.value }))}
            />
            <input
              className="v3-input"
              placeholder="Email (optionnel)"
              value={nouveauJoueur.email}
              onChange={(e) => setNouveauJoueur((p) => ({ ...p, email: e.target.value }))}
            />
            <select
              className="v3-input"
              value={nouveauJoueur.categorieAge}
              onChange={(e) => setNouveauJoueur((p) => ({ ...p, categorieAge: e.target.value }))}
            >
              {V3_CATEGORIES_AGE.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              className="v3-input"
              value={nouveauJoueur.sexe}
              onChange={(e) => setNouveauJoueur((p) => ({ ...p, sexe: e.target.value }))}
            >
              <option value="M">Masculin</option>
              <option value="F">Féminin</option>
            </select>
            <button
              type="button"
              className="v3-btn v3-btn-primary"
              disabled={ajoutPending}
              onClick={() => void onAddJoueur()}
            >
              Ajouter le joueur
            </button>
          </div>
        ) : null}

        {tennis && !initial && joueurIds.length >= 2 ? (
          <button
            type="button"
            className="v3-btn v3-btn-ghost"
            onClick={() => (multi ? desactiverMulti() : activerMulti())}
          >
            {multi ? "↩ Un seul terrain" : "➕ Répartir sur plusieurs terrains"}
          </button>
        ) : null}

        {tennis && multi ? (
          <div className="v3-mini-form" style={{ display: "grid", gap: 12 }}>
            <p className="v3-lead mb-0">
              Choisis un terrain, des joueurs et un coach pour chaque groupe. Un joueur ne peut être que sur un terrain.
            </p>
            {groupes.map((g, i) => {
              const pris = new Set(groupes.filter((_, k) => k !== i).map((x) => x.terrainId));
              return (
                <div key={i} style={{ border: "1.5px solid #cfd8d1", borderRadius: 14, padding: 12, display: "grid", gap: 8, background: "#fff" }}>
                  <div className="v3-list-head">
                    <p className="v3-label mb-0">Terrain {i + 1}</p>
                    {groupes.length > 2 ? (
                      <button type="button" className="v3-btn v3-btn-ghost" onClick={() => setGroupes((prev) => prev.filter((_, k) => k !== i))}>
                        Retirer
                      </button>
                    ) : null}
                  </div>
                  <select className="v3-input" value={g.terrainId} onChange={(e) => majGroupe(i, { terrainId: e.target.value })} required>
                    <option value="">Choisir un terrain</option>
                    {libres.filter((t) => !pris.has(t.id)).map((t) => (
                      <option key={t.id} value={t.id}>{t.nom}</option>
                    ))}
                  </select>
                  <div className="v3-player-list">
                    {joueurIds.map((id) => (
                      <label key={id} className="v3-player">
                        <input type="checkbox" checked={groupesJoueurs[i]!.includes(id)} onChange={() => toggleJoueurGroupe(i, id)} />
                        {nomJoueur(id)}
                      </label>
                    ))}
                  </div>
                  <select className="v3-input" value={g.coachId} onChange={(e) => majGroupe(i, { coachId: e.target.value })}>
                    <option value="">Coach —</option>
                    {coachsListe.map((c) => (
                      <option key={c.id} value={c.id}>{v3NomComplet(c.prenom, c.nom)}</option>
                    ))}
                  </select>
                  <select className="v3-input" value={g.coach2Id} onChange={(e) => majGroupe(i, { coach2Id: e.target.value })}>
                    <option value="">2ᵉ coach (optionnel) —</option>
                    {coachsListe.filter((c) => c.id !== g.coachId).map((c) => (
                      <option key={c.id} value={c.id}>{v3NomComplet(c.prenom, c.nom)}</option>
                    ))}
                  </select>
                  {conflitsGroupes[i] ? <span className="v3-field-error">{conflitsGroupes[i]}</span> : null}
                </div>
              );
            })}
            {libres.length > groupes.length ? (
              <button
                type="button"
                className="v3-btn v3-btn-ghost"
                onClick={() => setGroupes((prev) => [...prev, { terrainId: libres.find((t) => !prev.some((g) => g.terrainId === t.id))?.id ?? "", joueurIds: [], coachId: "", coach2Id: "" }])}
              >
                + Ajouter un terrain
              </button>
            ) : null}
            {nonRepartis.length ? (
              <span className="v3-field-error">À répartir : {nonRepartis.map(nomJoueur).join(", ")}</span>
            ) : null}
          </div>
        ) : null}

        {tennis && !multi ? (
          <label className="v3-label">
            Court
            <select
              className="v3-input"
              value={terrainId}
              onChange={(e) => setTerrainId(e.target.value)}
              required
            >
              <option value="">{initial ? "Ajouter / changer le terrain" : "Choisir un terrain"}</option>
              {libres.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nom}
                </option>
              ))}
              {initial?.terrainId &&
                v3EstCourtTennis(initial.terrainId) &&
                !libres.some((t) => t.id === initial.terrainId) && (
                  <option value={initial.terrainId}>{initial.terrainNom ?? "Terrain actuel"} (occupé ?)</option>
                )}
            </select>
            {terrainsLoading ? (
              <span className="v3-lead mb-0">Chargement des terrains…</span>
            ) : libres.length === 0 ? (
              <span className="v3-field-error">Aucun terrain libre sur ce créneau.</span>
            ) : null}
            {conflitCourt ? <span className="v3-field-error">{conflitCourt}</span> : null}
            {initial && !initial.terrainId && (
              <span className="v3-lead mb-0">Cette séance Tennis n’a pas encore de terrain.</span>
            )}
          </label>
        ) : null}

        {physique ? (
          <label className="v3-label">
            Lieu
            <select
              className="v3-input"
              value={autreActivite ? V3_LIEU_AUTRE : lieuPhysiqueId}
              onChange={(e) => {
                const value = e.target.value;
                if (value === V3_LIEU_AUTRE) {
                  setAutreActivite(true);
                  setLieuPhysiqueId("");
                  return;
                }
                setAutreActivite(false);
                setLieuPhysiqueId(value);
                setLieu("");
              }}
              required
            >
              <option value="">Choisir un lieu</option>
              {V3_LIEUX_PHYSIQUE.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nom}
                </option>
              ))}
              <option value={V3_LIEU_AUTRE}>Autre activité…</option>
            </select>
            {conflitCourt && !tennis ? <span className="v3-field-error">{conflitCourt}</span> : null}
          </label>
        ) : kine ? (
          <label className="v3-label">
            Lieu
            <select
              className="v3-input"
              value={kineAutre ? V3_LIEU_AUTRE : V3_LIEU_SOINS_ID}
              onChange={(e) => {
                if (e.target.value === V3_LIEU_AUTRE) {
                  setKineAutre(true);
                  if (lieu === V3_LIEU_SOINS) setLieu("");
                  return;
                }
                setKineAutre(false);
                setLieu(V3_LIEU_SOINS);
              }}
            >
              <option value={V3_LIEU_SOINS_ID}>{V3_LIEU_SOINS}</option>
              <option value={V3_LIEU_AUTRE}>Autre activité…</option>
            </select>
          </label>
        ) : !tennis ? (
          <label className="v3-label">
            Autre activité…
            <input
              className="v3-input"
              value={lieu}
              onChange={(e) => setLieu(e.target.value)}
              placeholder="Boxe, surf, running plage…"
            />
          </label>
        ) : null}

        {kine && kineAutre ? (
          <label className="v3-label">
            Autre activité…
            <input
              className="v3-input"
              value={lieu}
              onChange={(e) => setLieu(e.target.value)}
              placeholder="Boxe, surf, running plage…"
              required
            />
          </label>
        ) : null}

        {physique && autreActivite ? (
          <label className="v3-label">
            Autre activité…
            <input
              className="v3-input"
              value={lieu}
              onChange={(e) => setLieu(e.target.value)}
              placeholder="Boxe, surf, running plage…"
              required
            />
          </label>
        ) : null}

        {multi ? null : (<>
        <div className="v3-list-head">
          <p className="v3-label mb-0">{kinePrincipal ? "Kiné / intervenant" : "Coach"}</p>
          {canAddPersonnes ? (
            <button
              type="button"
              className="v3-btn v3-btn-ghost"
              onClick={() => setAjoutCoachOpen((v) => !v)}
            >
              + Ajouter coach
            </button>
          ) : null}
        </div>
        <select className="v3-input" value={coachId} disabled={coachBloque} onChange={(e) => setCoachId(e.target.value)}>
          <option value="">—</option>
          {coachsListe.map((c) => (
            <option key={c.id} value={c.id}>
              {v3NomComplet(c.prenom, c.nom)}
              {v3EstKinePersonne(c.prenom, c.nom) ? " (kiné)" : ""}
            </option>
          ))}
        </select>
        <p className="v3-label mb-0">2ᵉ coach (optionnel)</p>
        <select className="v3-input" value={coach2Id} onChange={(e) => setCoach2Id(e.target.value)}>
          <option value="">—</option>
          {coachsListe
            .filter((c) => c.id !== coachId)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {v3NomComplet(c.prenom, c.nom)}
                {v3EstKinePersonne(c.prenom, c.nom) ? " (kiné)" : ""}
              </option>
            ))}
        </select>
        </>)}
        {kine && !kinePrincipal && kineCoach ? (
          <p className="v3-lead mb-0">Soins assurés par {v3NomComplet(kineCoach.prenom, kineCoach.nom)} (kiné) — visible dans Terrains &amp; Infra.</p>
        ) : null}
        {canAddPersonnes && ajoutCoachOpen ? (
          <div className="v3-mini-form">
            <input
              className="v3-input"
              placeholder="Prénom"
              value={nouveauCoach.prenom}
              onChange={(e) => setNouveauCoach((p) => ({ ...p, prenom: e.target.value }))}
            />
            <input
              className="v3-input"
              placeholder="Nom"
              value={nouveauCoach.nom}
              onChange={(e) => setNouveauCoach((p) => ({ ...p, nom: e.target.value }))}
            />
            <input
              className="v3-input"
              placeholder="Email (optionnel)"
              value={nouveauCoach.email}
              onChange={(e) => setNouveauCoach((p) => ({ ...p, email: e.target.value }))}
            />
            <button
              type="button"
              className="v3-btn v3-btn-primary"
              disabled={ajoutPending}
              onClick={() => void onAddCoach()}
            >
              Ajouter le coach
            </button>
          </div>
        ) : null}

        <label className="v3-label">
          Note
          <textarea className="v3-input v3-textarea" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>

        {semainePubliee ? (
          <label className="v3-check">
            <input type="checkbox" checked={notifier} onChange={(e) => setNotifier(e.target.checked)} />
            Notifier les joueurs
          </label>
        ) : null}

        {tropDeJoueurs ? (
          <p className="v3-notice">
            Maximum {maxJoueursTerrain} joueurs par terrain : utilisez « Répartir sur plusieurs terrains ».
          </p>
        ) : null}

        <div className="v3-panel-actions">
          <button type="submit" className="v3-btn v3-btn-primary" disabled={invalid}>
            {pending ? "Enregistrement…" : "Enregistrer"}
          </button>
          {!initial ? (
            <button
              type="button"
              className="v3-btn v3-btn-ghost"
              disabled={invalid}
              onClick={() => void save(true)}
            >
              Enregistrer + nouvelle
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}

function v3MinutesToHeureFrom(heureDebut: string): string {
  return v3FinDepuisDuree(heureDebut, 60);
}
