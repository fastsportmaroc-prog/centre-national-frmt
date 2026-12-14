"use client";

import { useEffect } from "react";

/** Efface le marqueur « juste connecté » pour que l'onglet Programme reste accessible. */
export function ClearAfterLogin() {
  useEffect(() => {
    document.cookie = "v3_after_login=; path=/; max-age=0; samesite=lax";
  }, []);
  return null;
}
