import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { ProgrammeWeek } from "@/v3/components/ProgrammeWeek";
import { v3TodayISO } from "@/v3/lib/format";
import { resolveV3JoueurId } from "@/v3/lib/identite.server";
import { loadSemaineProgramme } from "@/v3/lib/programme.server";

export default async function V3SemainePage() {
  const user = await getAuthUserFromServer();
  const joueurId = await resolveV3JoueurId(user);
  const date = v3TodayISO();
  const load = await loadSemaineProgramme({ date, joueurId, staff: false });

  return (
    <div>
      <h1 className="v3-h1">Ma semaine</h1>
      <p className="v3-lead">Lecture seule — tes séances des programmes publiés.</p>
      <ProgrammeWeek date={date} canEdit={false} load={load} />
    </div>
  );
}
