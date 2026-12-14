import type { V3Role } from "./roles";

export type V3NavItem = {
  href: string;
  label: string;
  emoji: string;
  /** Libellé court pour la barre du bas sur mobile. */
  court?: string;
};

const AUJOURDHUI: V3NavItem = { href: "/v3/aujourdhui", label: "Aujourd'hui", emoji: "📅" };
const SEMAINE: V3NavItem = { href: "/v3/semaine", label: "Semaine", emoji: "🗓️" };
const PROGRAMME: V3NavItem = { href: "/v3/programme", label: "Programme", emoji: "📋", court: "Prog." };
const TERRAINS: V3NavItem = { href: "/v3/terrains", label: "Terrains & Infra", emoji: "🎾", court: "Terrains" };
const HEBERGEMENT: V3NavItem = { href: "/v3/hebergement", label: "Hébergement", emoji: "🛏️", court: "Héberg." };
const RESTAURATION: V3NavItem = { href: "/v3/restauration", label: "Repas", emoji: "🍽️" };
const PERFORMANCE: V3NavItem = { href: "/v3/performance", label: "Performance", emoji: "⚡", court: "Perf." };
const STAGES: V3NavItem = { href: "/v3/stages", label: "Stages", emoji: "🏆" };
const PRESENCE: V3NavItem = { href: "/v3/presence", label: "Effectif", emoji: "👥" };
const QR: V3NavItem = { href: "/v3/qr", label: "Mon QR", emoji: "🔳" };
const SCAN: V3NavItem = { href: "/v3/scan", label: "Scan", emoji: "📷" };

export function v3NavForRole(role: V3Role): V3NavItem[] {
  if (role === "admin") {
    return [PRESENCE, PROGRAMME, TERRAINS, STAGES, PERFORMANCE, HEBERGEMENT, RESTAURATION];
  }
  if (role === "coach") {
    return [PROGRAMME, TERRAINS, PERFORMANCE, AUJOURDHUI];
  }
  if (role === "consultation") {
    return [PRESENCE, PROGRAMME, TERRAINS, PERFORMANCE, HEBERGEMENT];
  }
  if (role === "traiteur") {
    return [SCAN, RESTAURATION];
  }
  return [AUJOURDHUI, SEMAINE, PERFORMANCE, QR];
}

export function v3HomeForRole(role: V3Role): string {
  if (role === "consultation") return PRESENCE.href;
  if (role === "admin" || role === "coach") return PROGRAMME.href;
  if (role === "traiteur") return SCAN.href;
  return AUJOURDHUI.href;
}
