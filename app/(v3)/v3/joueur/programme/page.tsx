import { ProgrammeWeek } from "@/v3/components/ProgrammeWeek";
import { SoinsKineJoueur } from "@/v3/components/joueur/SoinsKineJoueur";
import { SansFiche } from "@/v3/components/joueur/JrBits";
import "@/v3/joueur.css";
import { v3TodayISO } from "@/v3/lib/format";
import { jrContexte } from "@/v3/lib/joueur.server";
import { loadSemaineProgramme } from "@/v3/lib/programme.server";

type Props = { searchParams: Promise<{ date?: string }> };

/** Programme du joueur : uniquement ses séances (le filtre est posé côté serveur à partir de son compte). */
export default async function JoueurProgrammePage({ searchParams }: Props) {
  const ctx = await jrContexte();
  if (!ctx.joueurId) return <SansFiche />;
  const params = await searchParams;
  const date = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : v3TodayISO();
  const load = await loadSemaineProgramme({ date, joueurId: ctx.joueurId, staff: false });
  return (
    <div className="v3-prog-page">
      <h1 className="v3-h1">Mon programme</h1>
      <p className="v3-lead">Mis à jour automatiquement par le staff.</p>
      <SoinsKineJoueur />
      <ProgrammeWeek date={date} canEdit={false} load={load} basePath="/v3/joueur/programme" />
    </div>
  );
}
