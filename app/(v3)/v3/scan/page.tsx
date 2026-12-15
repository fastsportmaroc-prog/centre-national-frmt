import { V3Empty, V3SchemaNotice } from "@/v3/components/V3Empty";
import { v3ExigerModule } from "@/v3/lib/acces.server";

export default async function V3ScanPage() {
  await v3ExigerModule("restauration.scan");

  return (
    <div>
      <h1 className="v3-h1">Scan repas</h1>
      <p className="v3-lead">Accès traiteur : scanner le QR, choisir le repas, valider. Anti-doublon par jour.</p>
      <V3SchemaNotice />
      <V3Empty
        title="Scan inactif"
        text="Le scan des repas arrive dans une prochaine version."
      />
    </div>
  );
}
