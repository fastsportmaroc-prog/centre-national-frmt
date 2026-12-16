"use server";

import { v3Peut } from "./acces.server";
import { loadOccupationNavigation, type V3OccupationNavigation } from "./occupancy.server";

/** Relecture d'une semaine déjà affichée, ou d'une semaine voisine. Même droit que la page. */
export async function rafraichirOccupationSemaine(date: string): Promise<V3OccupationNavigation | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (!(await v3Peut("terrains", "acces"))) return null;
  return loadOccupationNavigation(date);
}
