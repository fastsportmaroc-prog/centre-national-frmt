import { redirect } from "next/navigation";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { V3Empty, V3SchemaNotice } from "@/v3/components/V3Empty";
import { v3HomeForRole } from "@/v3/lib/nav";
import { v3CanSeeHebergement } from "@/v3/lib/roles";
import { v3RoleFromSession } from "@/v3/lib/roles.server";

export default async function V3HebergementPage() {
  const user = await getAuthUserFromServer();
  const role = await v3RoleFromSession(user);
  if (!v3CanSeeHebergement(role)) {
    redirect(v3HomeForRole(role));
  }

  return (
    <div>
      <h1 className="v3-h1">Hébergement CNE</h1>
      <p className="v3-lead">Lettre → facture établissement → paiement. Admin uniquement.</p>
      <V3SchemaNotice />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="v3-card">
          <p className="v3-brand-sub">Nuitées demandées</p>
          <p className="v3-h1">—</p>
        </div>
        <div className="v3-card">
          <p className="v3-brand-sub">Facturées</p>
          <p className="v3-h1">—</p>
        </div>
        <div className="v3-card">
          <p className="v3-brand-sub">Payées</p>
          <p className="v3-h1">—</p>
        </div>
      </div>
      <V3Empty
        title="Module en attente des tables app_heb_*"
        text="Les tables hebergements existantes ne seront pas modifiées. Nouvelles lettres / séjours / factures iront dans app_heb_lettres, app_heb_sejours, app_heb_factures."
      />
    </div>
  );
}
