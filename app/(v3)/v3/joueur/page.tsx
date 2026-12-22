import { AccueilJoueur } from "@/v3/components/joueur/AccueilJoueur";
import { SansFiche } from "@/v3/components/joueur/JrBits";
import { jrContexte, loadJrAccueil } from "@/v3/lib/joueur.server";

export default async function JoueurAccueilPage() {
  const ctx = await jrContexte();
  if (!ctx.joueurId) return <SansFiche />;
  const data = await loadJrAccueil(ctx);
  return <AccueilJoueur data={data} today={ctx.today} />;
}
