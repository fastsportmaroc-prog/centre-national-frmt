"use client";

import { useRouter } from "next/navigation";
import { V3_HEURES, v3FormatJourLong } from "@/v3/lib/format";
import type { V3OccupationJour } from "@/v3/lib/occupancy.server";
import { V3Empty } from "./V3Empty";

type Props = {
  data: V3OccupationJour;
};

export function TerrainsOccupancy({ data }: Props) {
  const router = useRouter();
  const cols = data.terrains.length + 1;

  function shiftDay(delta: number) {
    const [y, m, d] = data.date.split("-").map(Number);
    const next = new Date(y!, (m ?? 1) - 1, (d ?? 1) + delta);
    const iso = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`;
    router.push(`/v3/terrains?date=${iso}`);
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button type="button" className="v3-btn v3-btn-ghost" onClick={() => shiftDay(-1)}>
          ←
        </button>
        <p className="min-w-0 flex-1 text-center text-base font-semibold">{v3FormatJourLong(data.date)}</p>
        <button type="button" className="v3-btn v3-btn-ghost" onClick={() => shiftDay(1)}>
          →
        </button>
      </div>

      <p className="v3-lead">Occupation : {data.taux}% — vert = libre (lecture seule).</p>

      {data.terrains.length === 0 ? (
        <V3Empty
          title="Aucun terrain"
          text="Aucun enregistrement actif dans infrastructures (type terrain). Catalogue existant lu tel quel."
        />
      ) : (
        <div
          className="v3-grid-hours"
          style={{ gridTemplateColumns: `64px repeat(${data.terrains.length}, minmax(88px, 1fr))` }}
        >
          <div className="v3-cell" style={{ fontWeight: 700 }}>
            Heure
          </div>
          {data.terrains.map((t) => (
            <div key={t.id} className="v3-cell" style={{ fontWeight: 700 }}>
              {t.nom}
            </div>
          ))}
          {V3_HEURES.map((heure) => (
            <div key={heure} style={{ display: "contents" }}>
              <div className="v3-cell" style={{ fontWeight: 600 }}>
                {heure}
              </div>
              {data.terrains.map((terrain) => {
                const cell = data.creneaux.find(
                  (c) => c.terrainId === terrain.id && c.heure === heure
                );
                const occupe = cell?.occupe ?? false;
                return (
                  <div
                    key={`${terrain.id}-${heure}`}
                    className={occupe ? "v3-cell v3-cell-busy" : "v3-cell v3-cell-free"}
                    title={cell?.label ?? "Libre"}
                  >
                    {occupe ? "Occupé" : "Libre"}
                  </div>
                );
              })}
            </div>
          ))}
          <span className="sr-only">{cols} colonnes</span>
        </div>
      )}
    </div>
  );
}
