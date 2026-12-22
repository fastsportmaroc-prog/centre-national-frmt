"use client";

import { useMemo, useState } from "react";
import { COMP_MAP_H, COMP_MAP_LAND, COMP_MAP_W } from "@/v3/lib/competition-geo";
import { compDate, compDestination, compPeriode, type CompDepl } from "@/v3/lib/competition-types";
import { Flag } from "./Flag";

const X = (lng: number) => ((lng + 180) * COMP_MAP_W) / 360;
const Y = (lat: number) => ((84 - lat) * COMP_MAP_W) / 360;

type Groupe = { cle: string; lat: number; lng: number; titre: string; deplacements: CompDepl[] };

/** Carte du monde légère (SVG) : un repère par destination, un clic affiche joueurs, tournoi et dates. */
export function CompetitionMap({ deplacements, onOpen }: { deplacements: CompDepl[]; onOpen: (d: CompDepl) => void }) {
  const [sel, setSel] = useState<string | null>(null);
  const groupes = useMemo(() => {
    const m = new Map<string, Groupe>();
    for (const d of deplacements) {
      const { lat, lng } = d.tournoi;
      if (lat == null || lng == null) continue;
      const cle = `${lat.toFixed(1)}:${lng.toFixed(1)}`;
      const g = m.get(cle) ?? { cle, lat, lng, titre: compDestination(d.tournoi), deplacements: [] };
      g.deplacements.push(d);
      m.set(cle, g);
    }
    return [...m.values()];
  }, [deplacements]);
  const sansPosition = deplacements.filter((d) => d.tournoi.lat == null || d.tournoi.lng == null).length;
  const actif = groupes.find((g) => g.cle === sel) ?? null;

  return (
    <div className="cp-map">
      <div className="cp-map-svgwrap">
        <svg viewBox={`0 0 ${COMP_MAP_W} ${COMP_MAP_H}`} role="img" aria-label="Carte des destinations des joueurs en compétition" className="cp-map-svg">
          <rect width={COMP_MAP_W} height={COMP_MAP_H} fill="#eef3f0" />
          <path d={COMP_MAP_LAND} fill="#d3ddd6" stroke="#a9b8ae" strokeWidth={0.4} />
          {groupes.map((g) => {
            const r = 5 + Math.min(g.deplacements.length, 6) * 1.2;
            const on = g.cle === sel;
            return (
              <g key={g.cle} transform={`translate(${X(g.lng)} ${Y(g.lat)})`} className="cp-pin" onClick={() => setSel(on ? null : g.cle)} role="button" tabIndex={0} aria-label={`${g.titre} : ${g.deplacements.length} joueur(s)`} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setSel(on ? null : g.cle)}>
                <circle r={r + 5} fill="#c1272d" opacity={on ? 0.25 : 0.14} />
                <circle r={r} fill={on ? "#006233" : "#c1272d"} stroke="#fff" strokeWidth={1.5} />
                {g.deplacements.length > 1 ? (
                  <text y={3.5} textAnchor="middle" fontSize={10} fontWeight={700} fill="#fff">
                    {g.deplacements.length}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>
      {actif ? (
        <div className="cp-map-detail">
          <p className="cp-map-detail-titre">{actif.titre}</p>
          {actif.deplacements.map((d) => (
            <button key={d.id} type="button" className="cp-map-ligne" onClick={() => onOpen(d)}>
              <Flag code={d.tournoi.paysCode} />
              <span className="cp-map-ligne-txt">
                <strong>{d.joueurNom}</strong>
                <small>
                  {d.tournoi.nom} · {compPeriode(d.tournoi.debut, d.tournoi.fin)}
                </small>
              </span>
              <small className="cp-map-ligne-retour">retour {compDate(d.retourConfirme ?? d.retourPrevu)}</small>
            </button>
          ))}
        </div>
      ) : (
        <p className="cp-map-aide">{groupes.length ? "Touchez un repère pour voir les joueurs, le tournoi et les dates." : "Aucune destination à afficher pour le moment."}</p>
      )}
      {sansPosition ? <p className="cp-map-aide">{sansPosition} déplacement{sansPosition > 1 ? "s" : ""} sans position géographique.</p> : null}
    </div>
  );
}
