import { redirect } from "next/navigation";
import { PermissionsView } from "@/v3/components/PermissionsView";
import { v3GetAcces, v3HomeFromAcces } from "@/v3/lib/acces.server";
import { loadPermissionsAdmin } from "@/v3/lib/permissions-admin.server";

export const dynamic = "force-dynamic";

/** Utilisateurs et permissions — administrateur principal uniquement (contrôle serveur). */
export default async function V3ParametresPage() {
  const acces = await v3GetAcces();
  if (!acces.proprietaire) redirect(v3HomeFromAcces(acces));
  const load = await loadPermissionsAdmin();
  return <PermissionsView load={load} />;
}
