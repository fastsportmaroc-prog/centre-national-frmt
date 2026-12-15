import { StagesView } from "@/v3/components/StagesView";
import { v3ExigerModule } from "@/v3/lib/acces.server";
import { loadStages } from "@/v3/lib/stages.server";

export const dynamic = "force-dynamic";

/** Stages nationaux : selon les permissions (contrôle serveur + base). */
export default async function V3StagesPage() {
  await v3ExigerModule("stages");
  const load = await loadStages();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Casablanca" });
  return <StagesView load={load} today={today} />;
}
