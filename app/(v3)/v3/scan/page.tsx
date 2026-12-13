import { redirect } from "next/navigation";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { V3Empty, V3SchemaNotice } from "@/v3/components/V3Empty";
import { v3HomeForRole } from "@/v3/lib/nav";
import { v3RoleFromSession } from "@/v3/lib/roles.server";

export default async function V3ScanPage() {
  const user = await getAuthUserFromServer();
  const role = await v3RoleFromSession(user);
  if (role !== "traiteur" && role !== "admin") {
    redirect(v3HomeForRole(role));
  }

  return (
    <div>
      <h1 className="v3-h1">Scan repas</h1>
      <p className="v3-lead">Accès traiteur : scanner le QR, choisir le repas, valider. Anti-doublon par jour.</p>
      <V3SchemaNotice />
      <V3Empty
        title="Scan inactif"
        text="Le rôle Traiteur vivra dans app_identites (pas d’ALTER sur profiles.role)."
      />
    </div>
  );
}
