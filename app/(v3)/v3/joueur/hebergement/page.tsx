import { HebergementJoueur } from "@/v3/components/joueur/HebergementJoueur";
import { SansFiche } from "@/v3/components/joueur/JrBits";
import { jrAcces, jrContexte, jrDemandes, jrSejours } from "@/v3/lib/joueur.server";

export default async function JoueurHebergementPage() {
  const ctx = await jrContexte();
  if (!ctx.joueurId) return <SansFiche />;
  const [acces, sejours, demandes] = await Promise.all([jrAcces(ctx.joueurId), jrSejours(), jrDemandes(ctx.joueurId)]);
  return <HebergementJoueur acces={acces} sejours={sejours} demandes={demandes} today={ctx.today} />;
}
