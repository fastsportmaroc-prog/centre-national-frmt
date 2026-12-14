import { redirect } from "next/navigation";
import { PerformanceView } from "@/v3/components/PerformanceView";
import { resolveV3JoueurId } from "@/v3/lib/identite.server";
import { v3HomeForRole } from "@/v3/lib/nav";
import { loadPerformance } from "@/v3/lib/performance.server";
import { v3CanSeePerformance } from "@/v3/lib/roles";
import { v3GetRole, v3GetUser } from "@/v3/lib/session.server";

export default async function V3PerformancePage() {
  const role = await v3GetRole();
  if (!v3CanSeePerformance(role)) {
    redirect(v3HomeForRole(role));
  }
  const selfId = role === "joueur" ? await resolveV3JoueurId(await v3GetUser()) : null;
  const load = await loadPerformance({ seulJoueurId: role === "joueur" ? selfId ?? "00000000-0000-0000-0000-000000000000" : null, admin: role === "admin" });
  return <PerformanceView load={load} role={role as "admin" | "coach" | "consultation" | "joueur"} selfId={selfId} />;
}
