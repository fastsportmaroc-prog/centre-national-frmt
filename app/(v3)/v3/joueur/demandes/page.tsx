import { DemandesJoueur } from "@/v3/components/joueur/DemandesJoueur";
import { SansFiche } from "@/v3/components/joueur/JrBits";
import { jrContexte, jrDemandes, jrSejours } from "@/v3/lib/joueur.server";
import type { DemandeType } from "@/v3/lib/joueur-types";

type Props = { searchParams: Promise<{ nouvelle?: string }> };

export default async function JoueurDemandesPage({ searchParams }: Props) {
  const ctx = await jrContexte();
  if (!ctx.joueurId) return <SansFiche />;
  const [demandes, sejours, params] = await Promise.all([jrDemandes(ctx.joueurId), jrSejours(), searchParams]);
  return <DemandesJoueur demandes={demandes} sejours={sejours} today={ctx.today} ouvrir={(params.nouvelle as DemandeType | undefined) ?? null} />;
}
