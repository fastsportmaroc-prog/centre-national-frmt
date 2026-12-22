import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LogistiqueView } from "@/v3/components/logistique/LogistiqueView";
import { v3GetAcces, v3HomeFromAcces } from "@/v3/lib/acces.server";
import { loadDemandesLogistique } from "@/v3/lib/joueur-logistique.server";
import { loadLogistique } from "@/v3/lib/logistique.server";

/** Espace Logistique : réservé au compte propriétaire (s.abderrazzaq). */
export default async function V3LogistiquePage() {
  const acces = await v3GetAcces();
  if (!acces.proprietaire) redirect(v3HomeFromAcces(acces));
  const [load, demandes] = await Promise.all([loadLogistique(), loadDemandesLogistique()]);
  return (
    <Suspense fallback={<p className="v3-lead">Chargement de la logistique…</p>}>
      <LogistiqueView load={load} demandes={demandes} />
    </Suspense>
  );
}
