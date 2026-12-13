import { redirect } from "next/navigation";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { TerrainsOccupancy } from "@/v3/components/TerrainsOccupancy";
import { v3TodayISO } from "@/v3/lib/format";
import { v3HomeForRole } from "@/v3/lib/nav";
import { loadOccupationJour } from "@/v3/lib/occupancy.server";
import { v3CanSeeTerrains, v3RoleFromUser } from "@/v3/lib/roles";

type Props = {
  searchParams: Promise<{ date?: string }>;
};

export default async function V3TerrainsPage({ searchParams }: Props) {
  const user = await getAuthUserFromServer();
  const role = v3RoleFromUser(user);
  if (!v3CanSeeTerrains(role)) {
    redirect(v3HomeForRole(role));
  }

  const params = await searchParams;
  const date = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : v3TodayISO();
  const data = await loadOccupationJour(date);

  return (
    <div>
      <h1 className="v3-h1">Occupation des terrains</h1>
      <p className="v3-lead">
        Terrains du catalogue existant, occupation = réservations back-office + séances Tennis
        (`app_seances`).
      </p>
      <TerrainsOccupancy data={data} />
    </div>
  );
}
