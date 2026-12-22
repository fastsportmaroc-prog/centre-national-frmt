import { SansFiche } from "@/v3/components/joueur/JrBits";
import { TransportJoueur } from "@/v3/components/joueur/TransportJoueur";
import { jrContexte, jrDemandes, jrDeplacements } from "@/v3/lib/joueur.server";

export default async function JoueurTransportPage() {
  const ctx = await jrContexte();
  if (!ctx.joueurId) return <SansFiche />;
  const [demandes, deps] = await Promise.all([jrDemandes(ctx.joueurId), jrDeplacements()]);
  return <TransportJoueur billets={demandes.filter((d) => d.type === "billet")} deplacements={deps} today={ctx.today} />;
}
