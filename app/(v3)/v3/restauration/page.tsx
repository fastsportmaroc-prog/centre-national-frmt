import { redirect } from "next/navigation";
import { V3Empty } from "@/v3/components/V3Empty";
import { v3HomeForRole } from "@/v3/lib/nav";
import { v3CanSeeRestauration } from "@/v3/lib/roles";
import { v3GetRole } from "@/v3/lib/session.server";

export default async function V3RestaurationPage() {
  const role = await v3GetRole();
  if (!v3CanSeeRestauration(role)) {
    redirect(v3HomeForRole(role));
  }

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
