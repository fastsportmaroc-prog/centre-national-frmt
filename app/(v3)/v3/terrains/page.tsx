import { TerrainsOccupancy } from "@/v3/components/TerrainsOccupancy";
import { v3ExigerModule, v3Peut } from "@/v3/lib/acces.server";
import { loadCatalogueCoachs, loadCatalogueJoueurs } from "@/v3/lib/catalogue.server";
import { v3TodayISO } from "@/v3/lib/format";
import { loadOccupationJour, loadOccupationSemaine } from "@/v3/lib/occupancy.server";
import { loadSemaineProgramme } from "@/v3/lib/programme.server";

type Props = {
  searchParams: Promise<{ date?: string }>;
};

export default async function V3TerrainsPage({ searchParams }: Props) {
  await v3ExigerModule("terrains");
  const canEdit = (await v3Peut("programme", "ajouter")) || (await v3Peut("programme", "modifier"));
  const canAddPersonnes = canEdit && (await v3Peut("personnes", "ajouter"));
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
        canAddPersonnes={canAddPersonnes}
        programme={programme}
      />
    </div>
  );
}
