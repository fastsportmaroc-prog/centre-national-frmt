import { V3Empty, V3SchemaNotice } from "@/v3/components/V3Empty";
import { v3ExigerModule } from "@/v3/lib/acces.server";

export default async function V3QrPage() {
  await v3ExigerModule("restauration");
  return (
    <div>
      <h1 className="v3-h1">Mon QR repas</h1>
      <p className="v3-lead">À présenter au traiteur pour Petit-déj / Déjeuner / Dîner / Collation.</p>
      <V3SchemaNotice />
      <V3Empty
        title="QR non généré"
        text="Le QR sera lié à ton compte joueur (lecture de joueurs + app_identites), sans modifier les tables existantes."
      />
    </div>
  );
}
