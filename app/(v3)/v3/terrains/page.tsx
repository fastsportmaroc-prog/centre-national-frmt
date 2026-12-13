import { redirect } from "next/navigation";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { TerrainsOccupancy } from "@/v3/components/TerrainsOccupancy";
import { v3CanAddPersonnes } from "@/v3/lib/admins";
import { loadCatalogueCoachs, loadCatalogueJoueurs } from "@/v3/lib/catalogue.server";
import { v3TodayISO } from "@/v3/lib/format";
import { v3HomeForRole } from "@/v3/lib/nav";
import { loadOccupationJour, loadOccupationSemaine } from "@/v3/lib/occupancy.server";
import { loadSemaineProgramme } from "@/v3/lib/programme.server";
import { v3CanEditProgramme, v3CanSeeTerrains } from "@/v3/lib/roles";
import { v3RoleFromSession } from "@/v3/lib/roles.server";

type Props = {
  searchParams: Promise<{ date?: string }>;
};

export default async function V3TerrainsPage({ searchParams }: Props) {
  const user = await getAuthUserFromServer();
  const role = await v3RoleFromSession(user);
  if (!v3CanSeeTerrains(role)) {
    redirect(v3HomeForRole(role));
  }

  const canEdit = v3CanEditProgramme(role);
  const params = await searchParams;
  const date = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : v3TodayISO();
  const [data, semaine, programme, joueurs, coachs] = await Promise.all([
    loadOccupationJour(date),
    loadOccupationSemaine(date),
    canEdit
      ? loadSemaineProgramme({ date, joueurId: null, staff: true })
      : Promise.resolve(null),
    canEdit ? loadCatalogueJoueurs() : Promise.resolve([]),
    canEdit ? loadCatalogueCoachs() : Promise.resolve([]),
  ]);
  if (programme && canEdit) {
    programme.joueurs = joueurs.length ? joueurs : programme.joueurs;
    programme.coachs = coachs.length ? coachs : programme.coachs;
  }

  return (
    <div>
      <h1 className="v3-h1">Terrains & Infra</h1>
      <TerrainsOccupancy
        data={data}
        semaine={semaine}
        canEdit={canEdit}
        canAddPersonnes={canEdit && v3CanAddPersonnes(user?.email)}
        programme={programme}
      />
    </div>
  );
}
