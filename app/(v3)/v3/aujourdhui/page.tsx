import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { TodayView } from "@/v3/components/TodayView";
import { v3TodayISO } from "@/v3/lib/format";
import { resolveV3JoueurId } from "@/v3/lib/identite.server";
import { loadJourProgramme } from "@/v3/lib/programme.server";
import { v3CanEditProgramme, v3IsConsultation } from "@/v3/lib/roles";
import { v3RoleFromSession } from "@/v3/lib/roles.server";

export default async function V3AujourdhuiPage() {
  const user = await getAuthUserFromServer();
  const role = await v3RoleFromSession(user);
  const staff = v3CanEditProgramme(role);
  const lecteur = v3IsConsultation(role);
  const joueurId = staff || lecteur ? null : await resolveV3JoueurId(user);
  const date = v3TodayISO();
  const load = await loadJourProgramme({ date, joueurId, staff, lecteur });
  return <TodayView date={date} load={load} />;
}
