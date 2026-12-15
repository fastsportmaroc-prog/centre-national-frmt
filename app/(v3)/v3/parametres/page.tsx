import { redirect } from "next/navigation";
import { ParametresView } from "@/v3/components/ParametresView";
import { v3EstProprietaire } from "@/v3/lib/admins";
import { loadComptes } from "@/v3/lib/comptes.server";
import { v3HomeForRole } from "@/v3/lib/nav";
import { v3GetRole, v3GetUser } from "@/v3/lib/session.server";

export const dynamic = "force-dynamic";

/** Paramètres — comptes et autorisations : réservé à s.abderrazzaq (contrôle serveur). */
export default async function V3ParametresPage() {
  const user = await v3GetUser();
  if (!user || !v3EstProprietaire(user.email)) redirect(v3HomeForRole(await v3GetRole()));
  const load = await loadComptes(user.email);
  return <ParametresView load={load} />;
}
