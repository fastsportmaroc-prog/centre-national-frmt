import { redirect } from "next/navigation";
import { V3Empty } from "@/v3/components/V3Empty";
import { v3ExigerModule, v3Perimetre } from "@/v3/lib/acces.server";

export default async function V3RestaurationPage() {
  await v3ExigerModule("restauration");
  if ((await v3Perimetre("restauration")) === "perso") redirect("/v3/qr");

  return (
    <div>
      <h1 className="v3-h1">Restauration</h1>
      <p className="v3-lead">Repas, consommations et factures du traiteur.</p>
      <V3Empty
        title="Bientôt disponible"
        text="Le suivi des repas (QR, consommations, factures) arrive dans une prochaine version."
      />
    </div>
  );
}
