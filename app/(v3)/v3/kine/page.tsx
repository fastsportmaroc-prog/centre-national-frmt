import { KinePlanning } from "@/v3/components/kine/KinePlanning";
import { v3ExigerModule } from "@/v3/lib/acces.server";
import { loadCatalogueJoueurs } from "@/v3/lib/catalogue.server";
import { v3TodayISO } from "@/v3/lib/format";
import { kinePeutEcrire } from "@/v3/lib/kine.server";

export const dynamic = "force-dynamic";

/** Planning des soins du kinésithérapeute (le programme du coach n'est jamais modifié). */
export default async function V3KinePage() {
  await v3ExigerModule("kine.planning");
  const [joueurs, canEdit] = await Promise.all([loadCatalogueJoueurs(), kinePeutEcrire("kine.planning", "ajouter")]);
  return <KinePlanning joueurs={joueurs} dateInitiale={v3TodayISO()} canEdit={canEdit} />;
}
