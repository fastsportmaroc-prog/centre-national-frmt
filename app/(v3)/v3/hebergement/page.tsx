import { HebergementView } from "@/v3/components/HebergementView";
import { v3ExigerModule, v3Peut } from "@/v3/lib/acces.server";
import { loadHebergement } from "@/v3/lib/hebergement.server";

export default async function V3HebergementPage() {
  await v3ExigerModule("hebergement");
  const [load, canEdit, canSupprimer, canFactures] = await Promise.all([
    loadHebergement(),
    v3Peut("hebergement", "modifier"),
    v3Peut("hebergement", "supprimer"),
    v3Peut("hebergement.factures", "voir"),
  ]);
  return <HebergementView load={load} canEdit={canEdit} canSupprimer={canSupprimer} canFactures={canFactures} />;
}
