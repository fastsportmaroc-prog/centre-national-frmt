import { redirect } from "next/navigation";
import { HebergementView } from "@/v3/components/HebergementView";
import { loadHebergement } from "@/v3/lib/hebergement.server";
import { v3HomeForRole } from "@/v3/lib/nav";
import { v3CanSeeHebergement } from "@/v3/lib/roles";
import { v3GetRole } from "@/v3/lib/session.server";

export default async function V3HebergementPage() {
  const role = await v3GetRole();
  if (!v3CanSeeHebergement(role)) {
    redirect(v3HomeForRole(role));
  }
  const load = await loadHebergement();
  return <HebergementView load={load} canEdit={role === "admin"} />;
}
