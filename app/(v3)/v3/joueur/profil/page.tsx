import { SansFiche } from "@/v3/components/joueur/JrBits";
import { ProfilJoueurView } from "@/v3/components/joueur/ProfilJoueur";
import { jrContexte, jrProfil } from "@/v3/lib/joueur.server";

export default async function JoueurProfilPage() {
  const ctx = await jrContexte();
  if (!ctx.joueurId) return <SansFiche />;
  const p = await jrProfil(ctx.joueurId);
  return p ? <ProfilJoueurView p={p} /> : <SansFiche />;
}
