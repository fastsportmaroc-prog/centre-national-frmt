"use client";

import { createContext, useContext } from "react";
import { v3PeutClient, v3PerimetreClient, type V3AccesClient, type V3Action } from "@/v3/lib/modules";

const Ctx = createContext<V3AccesClient | null>(null);

/** Permissions du compte connecté, pour adapter l'affichage (le serveur et la base contrôlent aussi). */
export function AccesProvider({ acces, children }: { acces: V3AccesClient | null; children: React.ReactNode }) {
  return <Ctx.Provider value={acces}>{children}</Ctx.Provider>;
}

export function useAcces(): V3AccesClient | null {
  return useContext(Ctx);
}

export function usePeut(code: string, action: V3Action | "acces" = "voir"): boolean {
  const acces = useContext(Ctx);
  return acces ? v3PeutClient(acces, code, action) : true;
}

export function usePerimetre(code: string) {
  return v3PerimetreClient(useContext(Ctx), code);
}
