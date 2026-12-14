import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { v3GetRole, v3GetUser } from "@/v3/lib/session.server";
import { ProgrammeWeek } from "@/v3/components/ProgrammeWeek";
import { v3TodayISO } from "@/v3/lib/format";
import { v3HomeForRole } from "@/v3/lib/nav";
import { loadCatalogueCoachs, loadCatalogueJoueurs } from "@/v3/lib/catalogue.server";
import { loadSemaineProgramme } from "@/v3/lib/programme.server";
import { v3CanAddPersonnes } from "@/v3/lib/admins";
import { v3CanEditProgramme, v3CanSeeProgramme, v3IsConsultation } from "@/v3/lib/roles";

type Props = {
  searchParams: Promise<{ date?: string }>;
};

export default async function V3ProgrammePage({ searchParams }: Props) {
  const [user, role] = await Promise.all([v3GetUser(), v3GetRole()]);
  if (!v3CanSeeProgramme(role)) {
    redirect(v3HomeForRole(role));
  }
  // Responsables (consultation) : juste après la connexion, accueil sur « Effectif ».
  // Cookie posé par la page de connexion, effacé dès l'arrivée sur Effectif.
  if (v3IsConsultation(role) && (await cookies()).get("v3_after_login")?.value === "1") {
    redirect(v3HomeForRole(role));
  }

  const canEdit = v3CanEditProgramme(role);
  const params = await searchParams;
  const date = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : v3TodayISO();
  const [load, joueurs, coachs] = await Promise.all([
    loadSemaineProgramme({
      date,
      joueurId: null,
      staff: canEdit,
      lecteur: v3IsConsultation(role),
    }),
    canEdit ? loadCatalogueJoueurs() : Promise.resolve([]),
    canEdit ? loadCatalogueCoachs() : Promise.resolve([]),
  ]);
  if (canEdit) {
    load.joueurs = joueurs.length ? joueurs : load.joueurs;
    load.coachs = coachs.length ? coachs : load.coachs;
  }

  return (
    <div className="v3-prog-page">
      <ProgrammeWeek
        date={date}
        canEdit={canEdit}
        canAddPersonnes={canEdit && v3CanAddPersonnes(user?.email)}
        load={load}
        basePath="/v3/programme"
      />
    </div>
  );
}
