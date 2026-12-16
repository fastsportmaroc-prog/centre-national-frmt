import type { V3Role } from "./roles";
import { v3PerimetreClient, v3PeutClient, type V3AccesClient } from "./modules";

export type V3NavItem = {
  href: string;
  label: string;
  emoji: string;
  /** Libellé court pour la barre du bas sur mobile. */
  court?: string;
  /** Absent de la barre du bas mobile (accessible par le menu ☰). */
  horsBarre?: boolean;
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
export const V3_NAV_LOGISTIQUE: V3NavItem = { href: "/v3/logistique", label: "Logistique", emoji: "📦", horsBarre: true };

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

/** Menu construit uniquement à partir des permissions : une rubrique non autorisée n'apparaît pas. */
export function v3NavFromAcces(acces: V3AccesClient): V3NavItem[] {
  const peut = (c: string) => v3PeutClient(acces, c, "acces");
  const perso = (c: string) => v3PerimetreClient(acces, c) === "perso";
  const items: V3NavItem[] = [];
  if (peut("effectif")) items.push(PRESENCE);
  if (peut("programme")) {
    if (perso("programme")) items.push(AUJOURDHUI, SEMAINE);
    else items.push(PROGRAMME);
  }
  if (peut("terrains")) items.push(TERRAINS);
  if (peut("stages")) items.push(STAGES);
  if (peut("performance")) items.push(PERFORMANCE);
  if (peut("hebergement")) items.push(HEBERGEMENT);
  if (peut("restauration")) {
    if (perso("restauration")) items.push(QR);
    else if (peut("restauration.scan") && !v3PeutClient(acces, "restauration", "modifier")) items.push(SCAN);
    else items.push(RESTAURATION);
  }
  // Espace Logistique : propriétaire uniquement (jamais attribuable par les permissions).
  if (acces.proprietaire) items.push(V3_NAV_LOGISTIQUE);
  return items;
}
