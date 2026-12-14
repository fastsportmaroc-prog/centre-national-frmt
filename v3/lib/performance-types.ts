/** Performance — types et calculs partagés (client + serveur). Aucune donnée médicale : aide à la décision. */

export type V3PerfSource = "whoop" | "demo";

export type V3PerfJoueur = {
  id: string;
  nom: string;
  photoUrl: string | null;
  categorie: string | null;
  coach: string | null;
  mineur: boolean;
};

export type V3PerfConnexion = {
  joueurId: string;
  statut: "non_connecte" | "en_attente" | "connecte" | "erreur" | "revoque";
  consentementAt: string | null;
  autorisationParentale: boolean;
  connecteAt: string | null;
  derniereSync: string | null;
  derniereErreur: string | null;
};

export type V3PerfJour = {
  joueurId: string;
  date: string;
  source: V3PerfSource;
  recovery: number | null;
  hrv: number | null;
  rhr: number | null;
  spo2: number | null;
  skinTemp: number | null;
  sleepMin: number | null;
  sleepPerf: number | null;
  sleepDebtMin: number | null;
  respRate: number | null;
  strain: number | null;
  calories: number | null;
};

export type V3PerfActivite = {
  id: string;
  joueurId: string;
  source: V3PerfSource;
  debut: string;
  fin: string | null;
  sport: string | null;
  strain: number | null;
  calories: number | null;
  fcMoy: number | null;
};

export type V3PerfSuivi = {
  id: string;
  joueurId: string;
  date: string;
  poidsKg: number | null;
  fatigue: number | null;
  sommeilRessenti: number | null;
  douleurs: number | null;
  douleursZone: string | null;
  motivation: number | null;
  dureeMin: number | null;
  rpe: number | null;
  charge: number | null;
  observations: string | null;
  recommandations: string | null;
};

export type V3PerfSeuils = {
  recup_faible: number;
  sommeil_min_h: number;
  fatigue_haute: number;
  hrv_baisse_pct: number;
  strain_eleve: number;
  acwr_max: number;
  rhr_hausse_pct: number;
  sync_max_h: number;
};

export const V3_PERF_SEUILS_DEFAUT: V3PerfSeuils = {
  recup_faible: 34,
  sommeil_min_h: 6.5,
  fatigue_haute: 8,
  hrv_baisse_pct: 20,
  strain_eleve: 18,
  acwr_max: 1.5,
  rhr_hausse_pct: 10,
  sync_max_h: 48,
};

export type V3PerfLoad = {
  ready: boolean;
  error: string | null;
  modeDemo: boolean;
  whoopConfigure: boolean;
  redirectUri: string;
  webhookUrl: string;
  seuils: V3PerfSeuils;
  joueurs: V3PerfJoueur[];
  connexions: V3PerfConnexion[];
  jours: V3PerfJour[];
  activites: V3PerfActivite[];
  suivi: V3PerfSuivi[];
  /** Joueurs de public.joueurs pas encore suivis (admin : ajout au suivi). */
  autresJoueurs: { id: string; nom: string }[];
};

export type V3PerfPeriode = "7" | "30" | "90" | "saison";

export const V3_PERF_PERIODES: { id: V3PerfPeriode; label: string }[] = [
  { id: "7", label: "7 j" },
  { id: "30", label: "30 j" },
  { id: "90", label: "90 j" },
  { id: "saison", label: "Saison" },
];

export type V3PerfZone = "vert" | "jaune" | "rouge" | "gris";

/** Couleurs WHOOP : vert 67-100, jaune 34-66, rouge 0-33, gris indisponible. */
export function v3PerfZone(recovery: number | null | undefined): V3PerfZone {
  if (recovery == null || Number.isNaN(recovery)) return "gris";
  if (recovery >= 67) return "vert";
  if (recovery >= 34) return "jaune";
  return "rouge";
}

export const V3_PERF_ZONE_COULEUR: Record<V3PerfZone, string> = {
  vert: "#16a34a",
  jaune: "#eab308",
  rouge: "#dc2626",
  gris: "#9ca3af",
};

export function v3IsoJour(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function v3PerfDebutPeriode(periode: V3PerfPeriode, today = new Date()): string {
  if (periode === "saison") return `${today.getFullYear()}-01-01`;
  const d = new Date(today);
  d.setDate(d.getDate() - Number(periode) + 1);
  return v3IsoJour(d);
}

export function v3Moyenne(values: (number | null | undefined)[]): number | null {
  const v = values.filter((x): x is number => typeof x === "number" && !Number.isNaN(x));
  if (!v.length) return null;
  return v.reduce((a, b) => a + b, 0) / v.length;
}

export function v3Arrondi(n: number | null | undefined, dec = 0): string {
  if (n == null || Number.isNaN(n)) return "—";
  return n.toLocaleString("fr-FR", { maximumFractionDigits: dec, minimumFractionDigits: dec });
}

export function v3DureeHm(min: number | null | undefined): string {
  if (min == null || Number.isNaN(min)) return "—";
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return `${h}h${String(m).padStart(2, "0")}`;
}

/** Un jour par joueur : WHOOP prioritaire sur la démo. */
export function v3PerfJoursFusion(jours: V3PerfJour[]): V3PerfJour[] {
  const map = new Map<string, V3PerfJour>();
  for (const j of jours) {
    const key = `${j.joueurId}|${j.date}`;
    const prev = map.get(key);
    if (!prev || (prev.source === "demo" && j.source === "whoop")) map.set(key, j);
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function v3PerfDernier(jours: V3PerfJour[], joueurId: string): V3PerfJour | null {
  let best: V3PerfJour | null = null;
  for (const j of jours) {
    if (j.joueurId !== joueurId) continue;
    if (!best || j.date > best.date) best = j;
  }
  return best;
}

/** Moyenne habituelle (28 jours précédant la date, hors jour courant). */
export function v3PerfBaseline(
  jours: V3PerfJour[],
  joueurId: string,
  champ: keyof Pick<V3PerfJour, "recovery" | "hrv" | "rhr" | "sleepMin" | "strain" | "respRate">,
  avant: string,
): number | null {
  const d = new Date(`${avant}T12:00:00`);
  d.setDate(d.getDate() - 28);
  const debut = v3IsoJour(d);
  return v3Moyenne(
    jours.filter((j) => j.joueurId === joueurId && j.date < avant && j.date >= debut).map((j) => j[champ]),
  );
}

/** Charge staff (durée × RPE) : aiguë 7 j / chronique 28 j (moyenne hebdo). */
export function v3PerfAcwr(suivi: V3PerfSuivi[], joueurId: string, today = new Date()): {
  aigue: number;
  chronique: number;
  ratio: number | null;
} {
  const t = v3IsoJour(today);
  const d7 = new Date(today);
  d7.setDate(d7.getDate() - 6);
  const d28 = new Date(today);
  d28.setDate(d28.getDate() - 27);
  const s7 = v3IsoJour(d7);
  const s28 = v3IsoJour(d28);
  let aigue = 0;
  let total28 = 0;
  for (const s of suivi) {
    if (s.joueurId !== joueurId || s.date > t) continue;
    const c = s.charge ?? 0;
    if (s.date >= s7) aigue += c;
    if (s.date >= s28) total28 += c;
  }
  const chronique = total28 / 4;
  return { aigue, chronique, ratio: chronique > 0 ? aigue / chronique : null };
}

export type V3PerfAlerte = {
  joueurId: string;
  type:
    | "recup_faible"
    | "sommeil"
    | "fatigue"
    | "hrv"
    | "strain"
    | "acwr"
    | "rhr"
    | "sync";
  niveau: "attention" | "info";
  message: string;
  date: string | null;
};

export const V3_PERF_ALERTE_LABEL: Record<V3PerfAlerte["type"], string> = {
  recup_faible: "Récupération faible",
  sommeil: "Sommeil insuffisant",
  fatigue: "Fatigue accumulée",
  hrv: "Baisse inhabituelle de la HRV",
  strain: "Charge physique élevée",
  acwr: "Charge d'entraînement en hausse",
  rhr: "FC de repos inhabituelle",
  sync: "Absence de synchronisation WHOOP",
};

export function v3PerfAlertes(load: V3PerfLoad, jours: V3PerfJour[], now = new Date()): V3PerfAlerte[] {
  const s = load.seuils;
  const out: V3PerfAlerte[] = [];
  const limiteRecente = new Date(now);
  limiteRecente.setDate(limiteRecente.getDate() - 2);
  const recente = v3IsoJour(limiteRecente);

  for (const joueur of load.joueurs) {
    const id = joueur.id;
    const d = v3PerfDernier(jours, id);
    if (d && d.date >= recente) {
      if (d.recovery != null && d.recovery < s.recup_faible) {
        out.push({ joueurId: id, type: "recup_faible", niveau: "attention", date: d.date, message: `Récupération ${d.recovery} %` });
      }
      if (d.sleepMin != null && d.sleepMin < s.sommeil_min_h * 60) {
        out.push({ joueurId: id, type: "sommeil", niveau: "attention", date: d.date, message: `Sommeil ${v3DureeHm(d.sleepMin)}` });
      }
      const hrvBase = v3PerfBaseline(jours, id, "hrv", d.date);
      if (d.hrv != null && hrvBase && d.hrv < hrvBase * (1 - s.hrv_baisse_pct / 100)) {
        out.push({
          joueurId: id,
          type: "hrv",
          niveau: "attention",
          date: d.date,
          message: `HRV ${v3Arrondi(d.hrv)} ms (habituelle ${v3Arrondi(hrvBase)} ms)`,
        });
      }
      const rhrBase = v3PerfBaseline(jours, id, "rhr", d.date);
      if (d.rhr != null && rhrBase && d.rhr > rhrBase * (1 + s.rhr_hausse_pct / 100)) {
        out.push({
          joueurId: id,
          type: "rhr",
          niveau: "attention",
          date: d.date,
          message: `FC repos ${d.rhr} bpm (habituelle ${v3Arrondi(rhrBase)} bpm)`,
        });
      }
      if (d.strain != null && d.strain >= s.strain_eleve) {
        out.push({ joueurId: id, type: "strain", niveau: "info", date: d.date, message: `Strain ${v3Arrondi(d.strain, 1)}` });
      }
    }

    const dernierSuivi = load.suivi
      .filter((x) => x.joueurId === id && x.fatigue != null)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (dernierSuivi && dernierSuivi.date >= recente && (dernierSuivi.fatigue ?? 0) >= s.fatigue_haute) {
      out.push({
        joueurId: id,
        type: "fatigue",
        niveau: "attention",
        date: dernierSuivi.date,
        message: `Fatigue ressentie ${dernierSuivi.fatigue}/10`,
      });
    }

    const acwr = v3PerfAcwr(load.suivi, id, now);
    if (acwr.ratio != null && acwr.ratio > s.acwr_max) {
      out.push({
        joueurId: id,
        type: "acwr",
        niveau: "attention",
        date: null,
        message: `Ratio aigu/chronique ${v3Arrondi(acwr.ratio, 2)}`,
      });
    }

    const cx = load.connexions.find((c) => c.joueurId === id);
    if (cx?.statut === "connecte") {
      const last = cx.derniereSync ? new Date(cx.derniereSync).getTime() : 0;
      if (now.getTime() - last > s.sync_max_h * 3600_000) {
        out.push({
          joueurId: id,
          type: "sync",
          niveau: "info",
          date: null,
          message: cx.derniereSync ? `Dernière synchro il y a plus de ${s.sync_max_h} h` : "Jamais synchronisé",
        });
      }
    }
  }
  return out;
}
