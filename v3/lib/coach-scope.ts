/** Périmètre « coach » : un coach ne modifie / n'annule que ses propres séances (sauf autorisation `programme.autres`). */
export type V3CoachScope = {
  /** Vrai = ne peut modifier que ses propres séances. */
  restreintModif: boolean;
  /** Vrai = ne peut annuler / supprimer que ses propres séances. */
  restreintSuppr: boolean;
  /** Fiche entraîneur reliée au compte connecté (par e-mail). */
  coachId: string | null;
};

export const V3_SCOPE_LIBRE: V3CoachScope = { restreintModif: false, restreintSuppr: false, coachId: null };

/** Règle en vigueur au Centre : 4 joueurs maximum par terrain de tennis. */
export const V3_MAX_JOUEURS_TERRAIN = 4;

type AvecCoachs = { coachId: string | null; coach2Id: string | null };

export function v3SeanceEstAMoi(scope: V3CoachScope, s: AvecCoachs): boolean {
  return Boolean(scope.coachId) && (s.coachId === scope.coachId || s.coach2Id === scope.coachId);
}

export function v3PeutModifierSeance(scope: V3CoachScope, s: AvecCoachs): boolean {
  return !scope.restreintModif || v3SeanceEstAMoi(scope, s);
}

export function v3PeutSupprimerSeance(scope: V3CoachScope, s: AvecCoachs): boolean {
  return !scope.restreintSuppr || v3SeanceEstAMoi(scope, s);
}
