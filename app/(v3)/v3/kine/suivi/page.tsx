import { KineSuivi } from "@/v3/components/kine/KineSuivi";
import { v3ExigerModule } from "@/v3/lib/acces.server";
import { loadCatalogueJoueurs } from "@/v3/lib/catalogue.server";
import { kinePeutEcrire } from "@/v3/lib/kine.server";

export const dynamic = "force-dynamic";

/** Suivi médical confidentiel : kiné habilité (écriture) et responsables habilités (consultation). */
export default async function V3KineSuiviPage() {
  await v3ExigerModule("kine.dossiers");
  const [joueurs, canEdit] = await Promise.all([loadCatalogueJoueurs(), kinePeutEcrire("kine.dossiers", "ajouter")]);
  return <KineSuivi joueurs={joueurs} canEdit={canEdit} />;
}
