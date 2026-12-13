import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { TodayView } from "@/v3/components/TodayView";
import { v3TodayISO } from "@/v3/lib/format";
import { resolveV3JoueurId } from "@/v3/lib/identite.server";
import { loadJourProgramme } from "@/v3/lib/programme.server";
import { v3CanEditProgramme, v3RoleFromUser } from "@/v3/lib/roles";

export default async function V3AujourdhuiPage() {
  const user = await getAuthUserFromServer();
  const role = v3RoleFromUser(user);
  const staff = v3CanEditProgramme(role);
  const joueurId = staff ? null : await resolveV3JoueurId(user);
  const date = v3TodayISO();
  const load = await loadJourProgramme({ date, joueurId, staff });
  return <TodayView date={date} load={load} />;
}
