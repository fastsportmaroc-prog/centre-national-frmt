import { v3FormatJourLong, v3WeekDates } from "@/v3/lib/format";
import type { V3AxeRow, V3ProgrammeLoad, V3SeanceView } from "@/v3/lib/programme.server";
import { V3Empty } from "./V3Empty";

type Props = {
  date: string;
  canEdit: boolean;
  load: V3ProgrammeLoad;
};

function SeanceLine({ s }: { s: V3SeanceView }) {
  const joueurs = s.joueurs.map((j) => j.prenom).join(" / ") || "—";
  const axe = s.axe2Emoji ? `${s.axeEmoji}+${s.axe2Emoji}` : s.axeEmoji;
  const lieu = s.terrainNom || s.lieu;
  return (
    <div className="mt-2 rounded-lg bg-[var(--v3-bg)] px-2 py-1.5 text-xs">
      <p className="font-semibold" style={{ color: s.axeCouleur }}>
        {s.heureDebut} {axe} {s.axeNom}
        {s.modifiee ? " · modifié" : ""}
        {s.statutProgramme === "brouillon" ? " · brouillon" : ""}
      </p>
      <p className="text-[var(--v3-muted)]">
        {joueurs}
        {lieu ? ` · ${lieu}` : ""}
      </p>
    </div>
  );
}

export function ProgrammeWeek({ date, canEdit, load }: Props) {
  const days = v3WeekDates(date);
  const axes: V3AxeRow[] = load.axes;

  if (!load.ready) {
    return (
      <V3Empty
        title="Données programme indisponibles"
        text={load.error ?? "Impossible de lire app_programmes / app_seances."}
      />
    );
  }

  const byDay = new Map<string, V3SeanceView[]>();
  for (const s of load.seances) {
    const list = byDay.get(s.dateSeance) ?? [];
    list.push(s);
    byDay.set(s.dateSeance, list);
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        {axes.map((axe) => (
          <span
            key={axe.id}
            className="inline-flex items-center gap-1 rounded-full px-3 py-2 text-sm font-semibold text-white"
            style={{ background: axe.couleur }}
          >
            {axe.emoji} {axe.nom}
          </span>
        ))}
      </div>

      {canEdit && (
        <div className="mb-4 flex flex-col gap-2 sm:flex-row">
          <button type="button" className="v3-btn v3-btn-primary" disabled>
            + Séance
          </button>
          <button type="button" className="v3-btn v3-btn-ghost" disabled>
            Dupliquer le jour
          </button>
          <button type="button" className="v3-btn v3-btn-ghost" disabled>
            Copier la semaine précédente
          </button>
        </div>
      )}

      <div className="v3-week">
        {days.map((iso) => {
          const list = byDay.get(iso) ?? [];
          return (
            <div key={iso} className="v3-day">
              <p className="v3-day-name">{v3FormatJourLong(iso)}</p>
              {list.length === 0 ? (
                <p className="mt-3 text-xs text-[var(--v3-muted)]">Aucune séance</p>
              ) : (
                list.map((s) => <SeanceLine key={s.id} s={s} />)
              )}
            </div>
          );
        })}
      </div>

      {load.seances.length === 0 && (
        <div className="mt-4">
          <V3Empty
            title="Aucune séance cette semaine"
            text="Les séances enregistrées dans app_seances s’afficheront ici."
          />
        </div>
      )}
    </div>
  );
}
