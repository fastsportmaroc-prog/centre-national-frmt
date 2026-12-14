import { timeToMinutes } from "./creneau";
import { V3_COURTS_TENNIS_IDS, V3_INFRA, V3_KINE_COL_ID, v3LibelleSurface } from "./lieux";
import type { V3OccupationBloc, V3Terrain } from "./occupancy.server";

export const V3_OCC_ROW = 64;

function rangesOf(blocs: V3OccupationBloc[]): { start: number; end: number }[] {
  return blocs
    .map((b) => {
      const start = timeToMinutes(b.heureDebut);
      return { start, end: start + Math.max(1, b.dureeMinutes) };
    })
    .sort((a, b) => a.start - b.start);
}

export function v3HeuresOccupees(blocs: V3OccupationBloc[]): number {
  const ranges = rangesOf(blocs);
  if (!ranges.length) return 0;
  let total = 0;
  let curStart = ranges[0]!.start;
  let curEnd = ranges[0]!.end;
  for (let i = 1; i < ranges.length; i++) {
    const range = ranges[i]!;
    if (range.start <= curEnd) {
      curEnd = Math.max(curEnd, range.end);
    } else {
      total += curEnd - curStart;
      curStart = range.start;
      curEnd = range.end;
    }
  }
  return total + (curEnd - curStart);
}

export function v3LabelHeures(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, "0")}`;
}

export function v3ColonnesTriees(terrains: V3Terrain[], blocs: V3OccupationBloc[]): V3Terrain[] {
  const minutes = new Map(
    terrains.map((terrain) => [terrain.id, v3HeuresOccupees(blocs.filter((b) => b.terrainId === terrain.id))])
  );
  return [...terrains].sort((a, b) => {
    const ma = minutes.get(a.id) ?? 0;
    const mb = minutes.get(b.id) ?? 0;
    if ((ma === 0) !== (mb === 0)) return ma === 0 ? 1 : -1;
    return mb - ma;
  });
}

export function v3PlageAuto(blocs: V3OccupationBloc[]): { start: number; end: number } {
  if (!blocs.length) return { start: 8 * 60, end: 18 * 60 };
  let first = 24 * 60;
  let last = 0;
  for (const bloc of blocs) {
    const start = timeToMinutes(bloc.heureDebut);
    first = Math.min(first, start);
    last = Math.max(last, start + Math.max(1, bloc.dureeMinutes));
  }
  const start = Math.min(8 * 60, Math.max(0, Math.floor((first - 60) / 60) * 60));
  const end = Math.max(18 * 60, Math.min(24 * 60, Math.ceil((last + 60) / 60) * 60));
  return { start, end: Math.max(end, start + 60) };
}

export function v3PlageComplete(): { start: number; end: number } {
  return { start: 7 * 60, end: 21 * 60 };
}

export function v3BandeauOccupation(terrains: V3Terrain[], blocs: V3OccupationBloc[]): string {
  const courts = terrains.filter((t) => V3_COURTS_TENNIS_IDS.includes(t.id));
  const used = courts.filter((t) => blocs.some((b) => b.terrainId === t.id));
  const minutesOf = (ids: string[]) =>
    ids.reduce((sum, id) => sum + v3HeuresOccupees(blocs.filter((b) => b.terrainId === id)), 0);
  const courtMinutes = minutesOf(used.map((t) => t.id));
  const terre = minutesOf(courts.filter((t) => v3LibelleSurface(t.surface) === "Terre battue").map((t) => t.id));
  const dur = minutesOf(courts.filter((t) => v3LibelleSurface(t.surface) === "Dur").map((t) => t.id));
  const salle = v3HeuresOccupees(blocs.filter((b) => b.terrainId === V3_INFRA.SALLE_FITNESS));
  const kine = v3HeuresOccupees(blocs.filter((b) => b.terrainId === V3_KINE_COL_ID));
  return `Courts : ${v3LabelHeures(courtMinutes)} / ${used.length} courts utilisés · Terre battue ${v3LabelHeures(terre)} · Dur ${v3LabelHeures(dur)} · Salle ${v3LabelHeures(salle)} · Kiné ${v3LabelHeures(kine)}`;
}

/** Salle fitness : plusieurs séances en même temps, jusqu'à 10 personnes sans conflit. */
export const V3_CAPACITE_FITNESS = 10;

export function v3BlocsEnConflit(blocs: V3OccupationBloc[]): Set<string> {
  const ids = new Set<string>();
  const fitness = blocs.filter((b) => b.terrainId === V3_INFRA.SALLE_FITNESS);
  for (const a of fitness) {
    const t = timeToMinutes(a.heureDebut);
    const actifs = fitness.filter((b) => {
      const b0 = timeToMinutes(b.heureDebut);
      return b0 <= t && t < b0 + Math.max(1, b.dureeMinutes);
    });
    const personnes = actifs.reduce((sum, b) => sum + Math.max(1, b.joueursComplets.length), 0);
    if (personnes > V3_CAPACITE_FITNESS) actifs.forEach((b) => ids.add(b.id));
  }
  for (let i = 0; i < blocs.length; i++) {
    const a = blocs[i]!;
    const a0 = timeToMinutes(a.heureDebut);
    const a1 = a0 + Math.max(1, a.dureeMinutes);
    for (let j = i + 1; j < blocs.length; j++) {
      const b = blocs[j]!;
      if (a.terrainId !== b.terrainId || a.terrainId === V3_INFRA.SALLE_FITNESS) continue;
      const b0 = timeToMinutes(b.heureDebut);
      const b1 = b0 + Math.max(1, b.dureeMinutes);
      if (a0 < b1 && b0 < a1) {
        ids.add(a.id);
        ids.add(b.id);
      }
    }
  }
  return ids;
}
