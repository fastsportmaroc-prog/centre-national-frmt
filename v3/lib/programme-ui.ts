import { rangesOverlap, seanceRange, timeToMinutes } from "./creneau";
import {
  v3FinDepuisDuree,
  v3NomCourt,
  v3ProchaineHeureRonde,
  v3TodayISO,
} from "./format";
import type { V3GroupeRecent, V3SeanceView } from "./programme-types";

export function v3SeancesDuJour(seances: V3SeanceView[], date: string): V3SeanceView[] {
  return seances
    .filter((s) => s.dateSeance === date)
    .sort((a, b) => timeToMinutes(a.heureDebut) - timeToMinutes(b.heureDebut));
}

export function v3DebutParDefaut(date: string, seances: V3SeanceView[], today = v3TodayISO()): string {
  const list = v3SeancesDuJour(seances, date).filter((s) => !s.annulee);
  if (list.length) {
    const last = list[list.length - 1]!;
    return v3FinDepuisDuree(last.heureDebut, last.dureeMinutes);
  }
  if (date === today) return v3ProchaineHeureRonde();
  return "09:00";
}

export function v3DernierCoachId(seances: V3SeanceView[]): string | null {
  const ordered = [...seances]
    .filter((s) => s.coachId && !s.annulee)
    .sort((a, b) => {
      if (a.dateSeance !== b.dateSeance) return b.dateSeance.localeCompare(a.dateSeance);
      return timeToMinutes(b.heureDebut) - timeToMinutes(a.heureDebut);
    });
  return ordered[0]?.coachId ?? null;
}

export function v3GroupesDepuisSeances(seances: V3SeanceView[], limit = 5): V3GroupeRecent[] {
  const seen = new Set<string>();
  const groupes: V3GroupeRecent[] = [];
  const ordered = [...seances].sort((a, b) => {
    if (a.dateSeance !== b.dateSeance) return b.dateSeance.localeCompare(a.dateSeance);
    return timeToMinutes(b.heureDebut) - timeToMinutes(a.heureDebut);
  });
  for (const seance of ordered) {
    if (seance.annulee || seance.joueurs.length < 2) continue;
    const ids = [...seance.joueurs.map((j) => j.id)].sort();
    const key = ids.join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    groupes.push({
      joueurIds: ids,
      label: seance.joueurs.map((j) => v3NomCourt(j.prenom, j.nom)).join(" · "),
    });
    if (groupes.length >= limit) break;
  }
  return groupes;
}

export function v3MergeGroupes(primary: V3GroupeRecent[], extra: V3GroupeRecent[], limit = 5): V3GroupeRecent[] {
  const seen = new Set<string>();
  const out: V3GroupeRecent[] = [];
  for (const g of [...primary, ...extra]) {
    const key = [...g.joueurIds].sort().join("|");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(g);
    if (out.length >= limit) break;
  }
  return out;
}

export function v3SeanceChevaucheHeure(seance: V3SeanceView, heure: string): boolean {
  const slot = seanceRange(seance.dateSeance, heure, 60);
  const range = seanceRange(seance.dateSeance, seance.heureDebut, seance.dureeMinutes);
  return rangesOverlap(slot.debut, slot.fin, range.debut, range.fin);
}

export function v3TypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable;
}

export function v3FiltrerSeances(
  seances: V3SeanceView[],
  filtre: { axeId: string | null; coachId: string | null; joueurQuery: string }
): V3SeanceView[] {
  const q = filtre.joueurQuery.trim().toLowerCase();
  return seances.filter((s) => {
    if (filtre.axeId && s.axeId !== filtre.axeId && s.axe2Id !== filtre.axeId) return false;
    if (filtre.coachId && s.coachId !== filtre.coachId) return false;
    if (q) {
      const hit = s.joueurs.some((j) => `${j.prenom} ${j.nom}`.toLowerCase().includes(q));
      if (!hit) return false;
    }
    return true;
  });
}
