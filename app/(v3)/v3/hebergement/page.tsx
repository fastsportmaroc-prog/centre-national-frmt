import { redirect } from "next/navigation";
import { V3Empty } from "@/v3/components/V3Empty";
import { v3HomeForRole } from "@/v3/lib/nav";
import { v3CanSeeHebergement } from "@/v3/lib/roles";
import { v3GetRole } from "@/v3/lib/session.server";

export default async function V3HebergementPage() {
  const role = await v3GetRole();
  if (!v3CanSeeHebergement(role)) {
    redirect(v3HomeForRole(role));
  }

  return (
    <div>
      <h1 className="v3-h1">Hébergement CNE</h1>
      <p className="v3-lead">Lettres d’hébergement, factures et paiements.</p>
      <V3Empty
        title="Bientôt disponible"
        text="Le suivi des lettres, séjours, factures et paiements arrive dans une prochaine version."
      />
    </div>
  );
}
