import { PresenceView } from "@/v3/components/PresenceView";
import { v3ExigerModule } from "@/v3/lib/acces.server";
import { v3CanEditPresence } from "@/v3/lib/presence-actions";
import { loadPresences } from "@/v3/lib/presence.server";
import { ClearAfterLogin } from "./ClearAfterLogin";

export default async function V3PresencePage() {
  await v3ExigerModule("effectif");
  const canEdit = await v3CanEditPresence();
  const load = await loadPresences(canEdit);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Casablanca" });
  return (
    <>
      <ClearAfterLogin />
      <PresenceView load={load} today={today} canEdit={canEdit} />
    </>
  );
}
