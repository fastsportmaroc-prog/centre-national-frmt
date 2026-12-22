import { Suspense } from "react";
import { CompetitionView } from "@/v3/components/competition/CompetitionView";
import { v3ExigerModule } from "@/v3/lib/acces.server";
import { loadCompetition } from "@/v3/lib/competition.server";

/** Rubrique « En compétition » : joueurs du Centre en déplacement (permissions : rubrique `competition`). */
export default async function V3CompetitionPage() {
  await v3ExigerModule("competition");
  const load = await loadCompetition();
  return (
    <Suspense fallback={<p className="v3-lead">Chargement…</p>}>
      <CompetitionView load={load} />
    </Suspense>
  );
}
