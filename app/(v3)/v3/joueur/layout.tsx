import { v3ExigerModule } from "@/v3/lib/acces.server";

/** Espace joueur : accès refusé sans la rubrique « espace_joueur » (et le serveur / la base contrôlent aussi). */
export default async function JoueurLayout({ children }: { children: React.ReactNode }) {
  await v3ExigerModule("espace_joueur");
  return <>{children}</>;
}
