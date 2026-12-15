import { PerformanceView } from "@/v3/components/PerformanceView";
import { v3ExigerModule, v3Peut, v3Perimetre } from "@/v3/lib/acces.server";
import { resolveV3JoueurId } from "@/v3/lib/identite.server";
import { loadPerformance } from "@/v3/lib/performance.server";
import { v3GetUser } from "@/v3/lib/session.server";

export default async function V3PerformancePage() {
  await v3ExigerModule("performance");
  const perso = (await v3Perimetre("performance")) === "perso";
  const gestion = await v3Peut("performance.whoop", "modifier");
  const saisie = (await v3Peut("performance", "ajouter")) || (await v3Peut("performance", "modifier"));
  const role = perso ? "joueur" : gestion ? "admin" : saisie ? "coach" : "consultation";
  const selfId = perso ? await resolveV3JoueurId(await v3GetUser()) : null;
  const load = await loadPerformance({ seulJoueurId: perso ? selfId ?? "00000000-0000-0000-0000-000000000000" : null, admin: gestion });
  return <PerformanceView load={load} role={role} selfId={selfId} />;
}
