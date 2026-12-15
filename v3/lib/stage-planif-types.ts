/** Planification d'un stage : journée type, journées personnalisées, besoins en terrains. */

export type V3PlanifCreneau = {
  id: string;
  debut: string; // "HH:MM"
  duree: number; // minutes
  axeId: string;
  libelle: string;
  /** null = tous les participants du stage. */
  joueurIds: string[] | null;
  /** Ajustement manuel du nombre de terrains (sinon calcul automatique). */
  nbTerrains: number | null;
  terrains: string[];
  coachIds: string[];
};

export type V3Planif = {
  joueursParTerrain: number;
  type: V3PlanifCreneau[];
  jours: Record<string, V3PlanifCreneau[]>;
  /** Terrains supplémentaires dont la disponibilité a été confirmée, par date. */
  confirmes: Record<string, string[]>;
};

export const V3_PLANIF_VIDE: V3Planif = { joueursParTerrain: 4, type: [], jours: {}, confirmes: {} };

export type V3TerrainStatut = "libre" | "partiel" | "occupe" | "indispo";

export type V3TerrainDispo = {
  id: string;
  nom: string;
  statut: V3TerrainStatut;
  supplementaire: boolean;
  occupants: string[];
};

export type V3CreneauDispo = {
  creneauId: string;
  terrains: V3TerrainDispo[];
  alternatives: string[]; // heures de début possibles le même jour
};

export type V3SeanceGeneree = {
  date: string;
  debut: string;
  duree: number;
  axe: string;
  terrain: string | null;
  coach: string | null;
  coach2: string | null;
  note: string;
  joueurs: string[];
  creneauId: string;
};

export type V3PlanifResult = {
  ok: boolean;
  error: string | null;
  seances?: number;
  conflits?: string[];
  avertissements?: string[];
};

export function v3BesoinTerrains(nbJoueurs: number, joueursParTerrain: number, manuel: number | null): number {
  if (manuel != null && manuel >= 0) return Math.round(manuel);
  if (nbJoueurs <= 0) return 0;
  return Math.ceil(nbJoueurs / Math.max(1, joueursParTerrain || 4));
}

export function v3MinutesHeure(h: string): number {
  const [a, b] = h.slice(0, 5).split(":").map(Number);
  return (a ?? 0) * 60 + (b ?? 0);
}

export function v3HeureMinutes(m: number): string {
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function v3JoursEntre(debut: string, fin: string): string[] {
  const out: string[] = [];
  const d = new Date(`${debut}T12:00:00Z`);
  const f = new Date(`${fin}T12:00:00Z`);
  while (d <= f && out.length < 62) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

export function v3NouvelId(): string {
  return Math.random().toString(36).slice(2, 10);
}

/**
 * Une séance par terrain attribué : joueurs répartis par terrain (dans l'ordre),
 * entraîneurs répartis à tour de rôle (2 maximum par séance).
 */
export function v3GenererSeances(params: {
  planif: V3Planif;
  dates: string[];
  participants: string[];
  intitule: string;
}): V3SeanceGeneree[] {
  const out: V3SeanceGeneree[] = [];
  for (const date of params.dates) {
    for (const c of params.planif.jours[date] ?? []) {
      const joueurs = (c.joueurIds ?? params.participants).filter(Boolean);
      const terrains = c.terrains.length ? c.terrains : [null];
      const parTerrain = Math.max(1, Math.ceil(joueurs.length / terrains.length));
      terrains.forEach((terrain, i) => {
        const groupe = terrain ? joueurs.slice(i * parTerrain, (i + 1) * parTerrain) : joueurs;
        const n = c.coachIds.length;
        const assignes = !n ? [] : [c.coachIds[i % n]!, ...(n > terrains.length && c.coachIds[i + terrains.length] ? [c.coachIds[i + terrains.length]!] : [])];
        out.push({
          date,
          debut: c.debut,
          duree: c.duree,
          axe: c.axeId,
          terrain,
          coach: assignes[0] ?? null,
          coach2: assignes[1] ?? null,
          note: `🏆 ${params.intitule}${c.libelle ? ` — ${c.libelle}` : ""}`,
          joueurs: groupe,
          creneauId: c.id,
        });
      });
    }
  }
  return out;
}
