import { redirect } from "next/navigation";
import { PresenceView } from "@/v3/components/PresenceView";
import { v3HomeForRole } from "@/v3/lib/nav";
import { v3CanEditPresence } from "@/v3/lib/presence-actions";
import { loadPresences } from "@/v3/lib/presence.server";
import { v3CanSeePresence } from "@/v3/lib/roles";
import { v3GetRole } from "@/v3/lib/session.server";
import { ClearAfterLogin } from "./ClearAfterLogin";

export default async function V3PresencePage() {
  const role = await v3GetRole();
  if (!v3CanSeePresence(role)) redirect(v3HomeForRole(role));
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
