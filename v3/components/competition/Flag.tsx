"use client";

import { useState } from "react";
import { compFlagUrl } from "@/v3/lib/competition-types";

/** Drapeau discret (image) ; repli sur le code pays si l'image n'est pas disponible (hors ligne). */
export function Flag({ code }: { code: string | null | undefined }) {
  const [erreur, setErreur] = useState(false);
  const url = compFlagUrl(code);
  if (!url || erreur) return code ? <span className="cp-flag cp-flag-code">{code.toUpperCase()}</span> : null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="cp-flag" src={url} alt={code?.toUpperCase() ?? ""} width={20} height={14} loading="lazy" onError={() => setErreur(true)} />;
}
