import { v3CreneauAffiche, v3FormatJourLong, v3NomCourt } from "@/v3/lib/format";
import type { V3ProgrammeLoad } from "@/v3/lib/programme-types";
import { V3Empty } from "./V3Empty";

export function TodayView({ date, load }: { date: string; load: V3ProgrammeLoad }) {
  if (!load.ready) {
    return (
      <div>
        <h1 className="v3-h1">Mon programme aujourd&apos;hui</h1>
        <p className="v3-lead">{v3FormatJourLong(date)}</p>
        <V3Empty
          title="Données programme indisponibles"
          text={load.error ?? "Impossible de lire les séances."}
        />
      </div>
    );
  }

  return (
    <div>
      <h1 className="v3-h1">Mon programme aujourd&apos;hui</h1>
      <p className="v3-lead">{v3FormatJourLong(date)}</p>
      {load.seances.length === 0 ? (
        <V3Empty
          title="Rien de prévu"
          text="Aucune séance publiée pour toi aujourd’hui."
        />
      ) : (
        <ol className="space-y-2">
          {load.seances.map((s) => {
            const joueurs = s.joueurs.map((j) => v3NomCourt(j.prenom, j.nom)).join(" / ");
            const lieu =
              s.terrainNom && s.lieu && s.lieu !== s.terrainNom
                ? `${s.terrainNom} · ${s.lieu}`
                : s.terrainNom || s.lieu;
            return (
              <li
                key={s.id}
                className="v3-card flex items-start gap-3"
                style={{ borderLeft: `4px solid ${s.axeCouleur}` }}
              >
                <span className="text-2xl leading-none">{s.axeEmoji}</span>
                <div className="min-w-0">
                  <p className="font-semibold">
                    {v3CreneauAffiche(s.heureDebut, s.dureeMinutes)} — {s.axeNom}
                    {s.axe2Nom ? ` + ${s.axe2Nom}` : ""}
                    {s.modifiee ? " · modifié" : ""}
                  </p>
                  <p className="v3-lead mb-0">
                    {joueurs || "—"}
                    {lieu ? ` · ${lieu}` : ""}
                    {s.coachNom ? ` · ${s.coachNom}` : ""}
                  </p>
                  {s.note ? <p className="mt-1 text-sm">{s.note}</p> : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
