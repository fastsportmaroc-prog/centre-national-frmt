"use client";

import { useRef } from "react";
import { v3CreneauAffiche } from "@/v3/lib/format";
import type { V3SeanceView } from "@/v3/lib/programme-types";

type Props = {
  s: V3SeanceView;
  canEdit: boolean;
  compact?: boolean;
  suivi?: React.ReactNode;
  onOpen?: () => void;
  onMenu?: () => void;
};

/** « Reda EL AOUNI » : prénom en casse normale, nom en majuscules. */
function nomComplet(prenom: string, nom: string): string {
  const p = prenom
    .trim()
    .toLowerCase()
    .replace(/(^|[\s-])(\p{L})/gu, (_m, sep: string, c: string) => sep + c.toUpperCase());
  return `${p} ${nom.trim().toUpperCase()}`.trim() || "—";
}

export function SeanceCard({ s, canEdit, compact, suivi, onOpen, onMenu }: Props) {
  const pressTimer = useRef<number | null>(null);
  const longPressed = useRef(false);

  const joueurs = s.joueurs.map((j) => nomComplet(j.prenom, j.nom)).join(", ") || "—";
  const axe = s.axe2Emoji ? `${s.axeEmoji}+${s.axe2Emoji}` : s.axeEmoji;
  const lieu =
    s.terrainNom && s.lieu && s.lieu !== s.terrainNom
      ? `${s.terrainNom} · ${s.lieu}`
      : s.terrainNom || s.lieu || "";

  function clearPress() {
    if (pressTimer.current != null) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  }

  function onPointerDown() {
    if (!canEdit || !onMenu) return;
    longPressed.current = false;
    clearPress();
    pressTimer.current = window.setTimeout(() => {
      longPressed.current = true;
      onMenu();
    }, 480);
  }

  function onClick() {
    if (longPressed.current) {
      longPressed.current = false;
      return;
    }
    onOpen?.();
  }

  const inner = (
    <>
      <span className="v3-seance-bar" style={{ background: s.axeCouleur }} />
      <div className="v3-seance-body">
        <p className="v3-seance-time">{v3CreneauAffiche(s.heureDebut, s.dureeMinutes)}</p>
        {s.stageNom ? (
          <p className="v3-seance-stage" title="Séance de stage national">
            🏆 {s.stageNom}
            {s.stageCategorie ? ` · ${s.stageCategorie}` : ""}
          </p>
        ) : null}
        <p className="v3-seance-axe">
          {axe} {s.axeNom}
          {s.axe2Nom ? ` + ${s.axe2Nom}` : ""}
        </p>
        <p className="v3-seance-players">{joueurs}</p>
        {lieu ? <p className="v3-seance-meta">{lieu}</p> : null}
        {s.coachNom ? <p className="v3-seance-meta">👤 {s.coachNom}</p> : null}
      </div>
    </>
  );

  return (
    <div className={`v3-seance${compact ? " v3-seance-compact" : ""}${s.annulee ? " v3-seance-annulee" : ""}${s.stageId ? " v3-seance-stage-bloc" : ""}`}>
      <div className="v3-seance-row">
        {onOpen ? (
          <button
            type="button"
            className="v3-seance-hit"
            onClick={onClick}
            onPointerDown={onPointerDown}
            onPointerUp={clearPress}
            onPointerLeave={clearPress}
            onPointerCancel={clearPress}
          >
            {inner}
          </button>
        ) : (
          <div className="v3-seance-hit">{inner}</div>
        )}
        {canEdit && onMenu ? (
          <button
            type="button"
            className="v3-seance-more"
            aria-label="Actions séance"
            onClick={(e) => {
              e.stopPropagation();
              onMenu();
            }}
          >
            …
          </button>
        ) : null}
      </div>
      {suivi}
    </div>
  );
}
