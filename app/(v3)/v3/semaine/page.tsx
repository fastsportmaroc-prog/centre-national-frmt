import { redirect } from "next/navigation";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { ProgrammeWeek } from "@/v3/components/ProgrammeWeek";
import { v3TodayISO } from "@/v3/lib/format";
import { resolveV3JoueurId } from "@/v3/lib/identite.server";
import { v3HomeForRole } from "@/v3/lib/nav";
import { loadSemaineProgramme } from "@/v3/lib/programme.server";
import { v3IsConsultation } from "@/v3/lib/roles";
import { v3RoleFromSession } from "@/v3/lib/roles.server";

type Props = {
  searchParams: Promise<{ date?: string }>;
};

export default async function V3SemainePage({ searchParams }: Props) {
  const user = await getAuthUserFromServer();
  const role = await v3RoleFromSession(user);
  if (v3IsConsultation(role)) {
    redirect(v3HomeForRole(role));
  }
  const joueurId = await resolveV3JoueurId(user);
  const params = await searchParams;
  const date = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : v3TodayISO();
  const load = await loadSemaineProgramme({ date, joueurId, staff: false });

  return (
    <div className="v3-prog-page">
      <h1 className="v3-h1">Ma semaine</h1>
      <p className="v3-lead">Lecture seule — tes séances des programmes publiés.</p>
      <ProgrammeWeek date={date} canEdit={false} load={load} basePath="/v3/semaine" />
    </div>
  );
}
