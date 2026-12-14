"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const FLAG = "v3_after_login";

/**
 * Juste après la connexion (marqueur posé par la page de connexion), envoie
 * les responsables sur leur accueil. Le marqueur est effacé immédiatement :
 * un clic ultérieur sur « Programme » reste sur Programme.
 */
export function AfterLoginHome({ redirectTo }: { redirectTo: string | null }) {
  const router = useRouter();
  useEffect(() => {
    let flagged = false;
    try {
      flagged = window.sessionStorage.getItem(FLAG) === "1";
      window.sessionStorage.removeItem(FLAG);
    } catch {
      flagged = false;
    }
    if (flagged && redirectTo) router.replace(redirectTo);
  }, [redirectTo, router]);
  return null;
}
