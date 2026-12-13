"use client";

import { useState } from "react";
import { v3NomComplet } from "@/v3/lib/format";
import { relancerNonLusAction } from "@/v3/lib/notifications-actions";
import type { V3LectureStats } from "@/v3/lib/notifications-types";
import { v3FormatHeureLecture } from "@/v3/lib/notifications-types";

type Props = {
  stats: V3LectureStats | undefined;
  cible: "semaine" | "seance";
  programmeId: string;
  seanceId?: string;
  compact?: boolean;
  onRelance?: (warnings: string[]) => void;
};

export function LectureSuivi({ stats, cible, programmeId, seanceId, compact, onRelance }: Props) {
  const [open, setOpen] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!stats) return null;
  if (stats.total === 0 && stats.joueurs.length === 0) return null;

  const label = `Lu ${stats.lus}/${stats.total}`;
  const nonLus = stats.joueurs.filter((j) => !j.sansCompte && !j.lu).length;

  async function relancer() {
    setPending(true);
    setError(null);
    const result = await relancerNonLusAction({
      cible,
      programmeId,
      seanceId: seanceId ?? null,
      confirmer,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setConfirmer(false);
    onRelance?.(result.warnings);
  }

  return (
    <div className={compact ? "mt-1" : "mt-1"}>
      <button
        type="button"
        className="v3-lu-btn"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        {label}
      </button>

      {open && (
        <div
          className="v3-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(false);
          }}
        >
          <div className="v3-modal" onClick={(e) => e.stopPropagation()}>
            <div className="v3-modal-head">
              <h2 className="v3-h1">Suivi de lecture</h2>
              <button type="button" className="v3-btn v3-btn-ghost" onClick={() => setOpen(false)}>
                Fermer
              </button>
            </div>
            <p className="v3-lead">{label}</p>
            {stats.error && <p className="v3-notice">{stats.error}</p>}
            {error && <p className="v3-notice">{error}</p>}
            <ul className="v3-lecture-list">
              {stats.joueurs.map((j) => (
                <li key={j.joueurId}>
                  {j.sansCompte ? "—" : j.lu ? "✅" : "⏳"}{" "}
                  {v3NomComplet(j.prenom, j.nom)}
                  {j.sansCompte
                    ? " · sans compte"
                    : j.lu
                      ? ` · lu à ${v3FormatHeureLecture(j.luAt) || "—"}`
                      : " · non lu"}
                </li>
              ))}
            </ul>
            {nonLus > 0 && (
              <div className="mt-3">
                <label className="v3-check">
                  <input
                    type="checkbox"
                    checked={confirmer}
                    onChange={(e) => setConfirmer(e.target.checked)}
                  />
                  Confirmer la relance des {nonLus} joueur{nonLus > 1 ? "s" : ""} non lu
                  {nonLus > 1 ? "s" : ""}
                </label>
                <button
                  type="button"
                  className="v3-btn v3-btn-primary mt-2 w-full"
                  disabled={pending || !confirmer}
                  onClick={() => void relancer()}
                >
                  Relancer les non-lus
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
