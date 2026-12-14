/** Catalogue V3 — ids `infrastructures` existants. Aucune écriture en base. */

export const V3_INFRA = {
  COURT_1: "ed8da259-78e7-4a02-afaa-0cdf20be06eb",
  COURT_2: "a55bade7-b42a-49ef-8fef-d23c0010b69d",
  COURT_3: "5bfbc61a-9f11-4213-aabe-2f897b81632c",
  COURT_4: "3e417720-344d-4cf3-8fe1-4f549679bf36",
  COURT_5: "3ec73cc4-42cc-472c-bccc-673d80cc0536",
  COURT_6: "37ab7531-405e-460d-ba46-921d32774223",
  COURT_7: "7f0f4849-c2fe-4f68-87dc-d6de513cce33",
  ESPACE_PHYSIQUE: "d3488f1c-c8b4-462b-9075-e3742232b99d",
  SALLE_FITNESS: "1700be6a-2b2f-48d5-ad29-38e6b79bb077",
  SALLE_NATATION: "648b28d2-7891-46ca-987b-42547af9835d",
} as const;

export type V3LieuGroupe = "tennis" | "physique";

export type V3LieuDef = {
  id: string;
  nom: string;
  groupe: V3LieuGroupe;
};

export const V3_LIEU_AUTRE = "__autre__";
export const V3_LIEU_SOINS = "Salle de soins";
export const V3_LIEU_SOINS_ID = "__soins__";
export const V3_KINE_COL_ID = "__kine__";

/** Kinésithérapeute du Centre — affecté automatiquement aux séances Kiné & soins. */
export const V3_KINE_NOM = "Hassan BEDDAA";

export function v3EstKinePersonne(prenom: string | null | undefined, nom: string | null | undefined): boolean {
  const full = `${prenom ?? ""} ${nom ?? ""}`.toLowerCase();
  return full.includes("beddaa") || full.includes("bedda");
}

/** Courts Tennis affichés dans /v3. */
export const V3_COURTS_TENNIS: V3LieuDef[] = [
  { id: V3_INFRA.COURT_1, nom: "Court 1", groupe: "tennis" },
  { id: V3_INFRA.COURT_2, nom: "Court 2", groupe: "tennis" },
  { id: V3_INFRA.COURT_3, nom: "Court 3", groupe: "tennis" },
  { id: V3_INFRA.COURT_4, nom: "Court 4", groupe: "tennis" },
  { id: V3_INFRA.COURT_5, nom: "Court 5", groupe: "tennis" },
];

/** Lieux Physique affichés dans /v3. */
export const V3_LIEUX_PHYSIQUE: V3LieuDef[] = [
  { id: V3_INFRA.SALLE_FITNESS, nom: "Salle fitness", groupe: "physique" },
  { id: V3_INFRA.ESPACE_PHYSIQUE, nom: "Physique extérieur CNE", groupe: "physique" },
];

/** Masqués dans /v3 uniquement (COURT 6, COURT 7, SALLE NATATION). */
export const V3_LIEUX_MASQUES_IDS: string[] = [
  V3_INFRA.COURT_6,
  V3_INFRA.COURT_7,
  V3_INFRA.SALLE_NATATION,
];

export const V3_LIEUX_VISIBLES: V3LieuDef[] = [...V3_COURTS_TENNIS, ...V3_LIEUX_PHYSIQUE];

export const V3_LIEUX_VISIBLES_IDS: string[] = V3_LIEUX_VISIBLES.map((l) => l.id);

export const V3_COURTS_TENNIS_IDS: string[] = V3_COURTS_TENNIS.map((l) => l.id);

export const V3_LIEUX_PHYSIQUE_IDS: string[] = V3_LIEUX_PHYSIQUE.map((l) => l.id);

const NOM_PAR_ID = new Map(V3_LIEUX_VISIBLES.map((l) => [l.id, l.nom]));

export function v3EstCourtTennis(id: string | null | undefined): boolean {
  return Boolean(id && V3_COURTS_TENNIS_IDS.includes(id));
}

export function v3EstLieuPhysique(id: string | null | undefined): boolean {
  return Boolean(id && V3_LIEUX_PHYSIQUE_IDS.includes(id));
}

export function v3EstLieuVisible(id: string | null | undefined): boolean {
  return Boolean(id && V3_LIEUX_VISIBLES_IDS.includes(id));
}

export function v3LibelleSurface(surface: string | null | undefined): string | null {
  const raw = (surface ?? "").trim();
  if (!raw) return null;
  const key = raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[-\s]+/g, "_");
  if (key.includes("terre")) return "Terre battue";
  if (key === "dur" || key.includes("dur") || key.includes("rapide") || key.includes("hard")) return "Dur";
  return raw.charAt(0).toUpperCase() + raw.slice(1).replace(/_/g, " ");
}

export function v3NomCourtAvecSurface(
  id: string | null | undefined,
  surface?: string | null,
  nomDb?: string | null
): string | null {
  const base = (id && NOM_PAR_ID.get(id)) || nomDb?.trim() || null;
  if (!base) return null;
  if (!id || !V3_COURTS_TENNIS_IDS.includes(id)) return base;
  const surf = v3LibelleSurface(surface);
  return surf ? `${base} · ${surf}` : base;
}

export function v3NomLieu(
  id: string | null | undefined,
  nomDb?: string | null,
  surface?: string | null
): string | null {
  if (id && V3_COURTS_TENNIS_IDS.includes(id)) {
    return v3NomCourtAvecSurface(id, surface, nomDb);
  }
  if (id && NOM_PAR_ID.has(id)) return NOM_PAR_ID.get(id) ?? null;
  const nom = nomDb?.trim();
  return nom || null;
}

export function v3AxeEstPhysique(cle: string | null | undefined, nom?: string | null): boolean {
  const c = (cle ?? "").toLowerCase();
  const n = (nom ?? "").toLowerCase();
  return c.includes("physique") || n.includes("physique");
}

export function v3AxeEstTennis(cle: string | null | undefined, lieuRequis?: boolean): boolean {
  return Boolean(lieuRequis) || (cle ?? "").toLowerCase() === "tennis";
}

export function v3AxeEstKine(cle: string | null | undefined, nom?: string | null): boolean {
  const c = (cle ?? "").toLowerCase();
  const n = (nom ?? "").toLowerCase();
  return c === "kine" || c.includes("kine") || n.includes("kiné") || n.includes("kine") || n.includes("soin");
}
