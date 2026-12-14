import { redirect } from "next/navigation";
import { StagesView } from "@/v3/components/StagesView";
import { v3HomeForRole } from "@/v3/lib/nav";
import { loadStages } from "@/v3/lib/stages.server";
import { v3GetRole } from "@/v3/lib/session.server";

export const dynamic = "force-dynamic";

/** Stages nationaux : administrateurs uniquement (contrôle serveur + RLS). */
export default async function V3StagesPage() {
  const role = await v3GetRole();
  if (role !== "admin") redirect(v3HomeForRole(role));
  const load = await loadStages();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Casablanca" });
  return <StagesView load={load} today={today} />;
}
