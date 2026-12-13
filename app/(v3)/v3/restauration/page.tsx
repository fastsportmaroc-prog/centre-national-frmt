import { redirect } from "next/navigation";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { V3Empty, V3SchemaNotice } from "@/v3/components/V3Empty";
import { v3HomeForRole } from "@/v3/lib/nav";
import { v3CanSeeRestauration } from "@/v3/lib/roles";
import { v3RoleFromSession } from "@/v3/lib/roles.server";

export default async function V3RestaurationPage() {
  const user = await getAuthUserFromServer();
  const role = await v3RoleFromSession(user);
  if (!v3CanSeeRestauration(role)) {
    redirect(v3HomeForRole(role));
  }

  return (
    <div>
      <h1 className="v3-h1">Restauration</h1>
      <p className="v3-lead">QR repas, scans traiteur, comparaison facture vs consommations.</p>
      <V3SchemaNotice />
      <V3Empty
        title="Module en attente des tables app_resto_*"
        text="Les tables restauration du back-office restent intactes. Consommations, tarifs et factures iront dans app_resto_consommations, app_resto_tarifs, app_resto_factures."
      />
    </div>
  );
}
