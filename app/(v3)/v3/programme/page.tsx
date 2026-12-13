import { redirect } from "next/navigation";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { ProgrammeWeek } from "@/v3/components/ProgrammeWeek";
import { v3TodayISO } from "@/v3/lib/format";
import { v3HomeForRole } from "@/v3/lib/nav";
import { loadSemaineProgramme } from "@/v3/lib/programme.server";
import { v3CanEditProgramme, v3RoleFromUser } from "@/v3/lib/roles";

export default async function V3ProgrammePage() {
  const user = await getAuthUserFromServer();
  const role = v3RoleFromUser(user);
  if (!v3CanEditProgramme(role)) {
    redirect(v3HomeForRole(role));
  }

  const date = v3TodayISO();
  const load = await loadSemaineProgramme({ date, joueurId: null, staff: true });

  return (
    <div>
      <h1 className="v3-h1">Programme de la semaine</h1>
      <p className="v3-lead">Séances lues depuis app_programmes et app_seances.</p>
      <ProgrammeWeek date={date} canEdit load={load} />
    </div>
  );
}
