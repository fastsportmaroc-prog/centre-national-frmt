"use client";

import { useEffect, useRef } from "react";
import { v3JourChip, v3TodayISO } from "@/v3/lib/format";
import type { V3SeanceView } from "@/v3/lib/programme-types";

type Props = {
  days: string[];
  selectedDay: string;
  seances: V3SeanceView[];
  canEdit?: boolean;
  onSelect: (day: string) => void;
  onAdd?: (day: string) => void;
};

export function ProgrammeDayStrip({ days, selectedDay, seances, canEdit = false, onSelect, onAdd }: Props) {
  const today = v3TodayISO();
  const selectedRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    selectedRef.current?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [selectedDay]);

  return (
    <div className="v3-daystrip" role="tablist" aria-label="Jours de la semaine">
      {days.map((iso) => {
        const list = seances.filter((s) => s.dateSeance === iso && !s.annulee);
        const color = list[0]?.axeCouleur ?? "transparent";
        return (
          <div
            key={iso}
            className="v3-daychip"
            data-selected={iso === selectedDay ? "true" : "false"}
            data-today={iso === today ? "true" : "false"}
          >
            <button
              ref={iso === selectedDay ? selectedRef : undefined}
              type="button"
              role="tab"
              className="v3-daychip-main"
              aria-selected={iso === selectedDay}
              onClick={() => onSelect(iso)}
            >
              <span className="v3-daychip-label">{v3JourChip(iso)}</span>
              <span className="v3-daychip-meta">
                <span className="v3-daychip-dot" style={{ background: list.length ? color : "transparent" }} />
                <span>{list.length}</span>
              </span>
            </button>
            {canEdit && onAdd ? (
              <button
                type="button"
                className="v3-daychip-add"
                aria-label={`Nouvelle séance ${v3JourChip(iso)}`}
                onClick={() => onAdd(iso)}
              >
                +
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
