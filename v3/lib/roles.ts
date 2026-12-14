import { normalizeAppRole, type AppRole } from "@/lib/types/app-roles";
import type { AuthUser } from "@/lib/types/auth";

/** Rôles de CNE Planning (indépendants de profiles.role — pas d'ALTER). */
export type V3Role = "joueur" | "coach" | "admin" | "traiteur" | "consultation";

export const V3_ROLE_LABELS: Record<V3Role, string> = {
  joueur: "Joueur",
  coach: "Coach",
  admin: "Admin",
  traiteur: "Traiteur",
  consultation: "Consultation",
};

/** Mapping lecture seule depuis le profil FRMT existant. */
export function v3RoleFromAppRole(role: AppRole): V3Role {
  if (role === "admin" || role === "direction") return "admin";
  if (role === "coach" || role === "entraineur") return "coach";
  if (role === "joueur") return "joueur";
  return "joueur";
}

export function v3RoleFromUser(user: AuthUser | null): V3Role {
  if (!user) return "joueur";
  return v3RoleFromAppRole(normalizeAppRole(user.appRole));
}

export function v3CanEditProgramme(role: V3Role): boolean {
  return role === "admin" || role === "coach";
}

export function v3CanSeeHebergement(role: V3Role): boolean {
  return role === "admin" || role === "consultation";
}

export function v3CanSeeRestauration(role: V3Role): boolean {
  return role === "admin" || role === "traiteur";
}

export function v3CanSeeTerrains(role: V3Role): boolean {
  return role === "admin" || role === "coach" || role === "consultation";
}

export function v3CanSeeProgramme(role: V3Role): boolean {
  return role === "admin" || role === "coach" || role === "consultation";
}

/** Présence (joueurs et staff au Centre) : admin, coach, consultation. */
export function v3CanSeePresence(role: V3Role): boolean {
  return role === "admin" || role === "coach" || role === "consultation";
}

/** Performance : tous sauf traiteur (le joueur ne voit que ses propres données — RLS). */
export function v3CanSeePerformance(role: V3Role): boolean {
  return role !== "traiteur";
}

export function v3IsConsultation(role: V3Role): boolean {
  return role === "consultation";
}
