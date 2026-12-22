import { redirect } from "next/navigation";
import { ProgrammeWeek } from "@/v3/components/ProgrammeWeek";
import { AfterLoginHome } from "./AfterLoginHome";
import { v3CoachScope } from "@/v3/lib/coach-scope.server";
import { v3ExigerModule, v3HomeFromAcces, v3Peut, v3Perimetre } from "@/v3/lib/acces.server";
import { v3TodayISO } from "@/v3/lib/format";
import { loadCatalogueCoachs, loadCatalogueJoueurs } from "@/v3/lib/catalogue.server";
import { loadSemaineProgramme } from "@/v3/lib/programme.server";

type Props = {
  searchParams: Promise<{ date?: string }>;
};

export default async function V3ProgrammePage({ searchParams }: Props) {
  const acces = await v3ExigerModule("programme");
  if ((await v3Perimetre("programme")) === "perso") redirect("/v3/aujourdhui");

  const scope = await v3CoachScope();
  const canEdit = (await v3Peut("programme", "ajouter")) || (await v3Peut("programme", "modifier"));
  const canAddPersonnes = canEdit && (await v3Peut("personnes", "ajouter"));
  const params = await searchParams;
  const date = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : v3TodayISO();
  const [load, joueurs, coachs] = await Promise.all([
    loadSemaineProgramme({
      date,
      joueurId: null,
      staff: canEdit,
      lecteur: !canEdit,
    }),
    canEdit ? loadCatalogueJoueurs() : Promise.resolve([]),
    canEdit ? loadCatalogueCoachs() : Promise.resolve([]),
  ]);
  if (canEdit) {
    load.joueurs = joueurs.length ? joueurs : load.joueurs;
    load.coachs = coachs.length ? coachs : load.coachs;
  }
  const home = v3HomeFromAcces(acces);

  return (
    <div className="v3-prog-page">
      <AfterLoginHome redirectTo={home !== "/v3/programme" ? home : null} />
      <ProgrammeWeek
        date={date}
        canEdit={canEdit}
        canAddPersonnes={canAddPersonnes}
        load={load}
        basePath="/v3/programme"
        scope={scope}
      />
    </div>
  );
}
