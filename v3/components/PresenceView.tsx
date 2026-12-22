"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deletePresenceAction, savePresenceAction, type V3PresenceInput } from "@/v3/lib/presence-actions";
import { compDate, COMP_STATUT_LABELS } from "@/v3/lib/competition-types";
import { v3DateCourte, v3Periode, v3PresentLe, type V3Presence, type V3PresenceLoad } from "@/v3/lib/presence-types";

const JOURS = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

function iso(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function parse(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
}
function addDays(s: string, n: number) {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return iso(d);
}
function lundiDe(s: string) {
  const d = parse(s);
  d.setDate(d.getDate() + (d.getDay() === 0 ? -6 : 1 - d.getDay()));
  return iso(d);
}
function titreSemaine(lundi: string) {
  const a = parse(lundi);
  const b = parse(addDays(lundi, 6));
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()} – ${b.getDate()} ${MOIS[b.getMonth()]} ${b.getFullYear()}`
    : `${a.getDate()} ${MOIS[a.getMonth()]} – ${b.getDate()} ${MOIS[b.getMonth()]} ${b.getFullYear()}`;
}
function initiales(nom: string) {
  return nom
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

function Avatar({ p }: { p: V3Presence }) {
  if (p.photoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="prs-avatar" src={p.photoUrl} alt="" loading="lazy" />;
  }
  return <span className={`prs-avatar prs-avatar-txt prs-avatar-${p.type}`}>{initiales(p.nom)}</span>;
}

const VIDE = (type: "joueur" | "staff", date: string): V3PresenceInput => ({
  type,
  personneId: "",
  nomLibre: "",
  fonction: type === "staff" ? "Coach" : "",
  dateArrivee: date,
  dateDepart: "",
  note: "",
});

export function PresenceView({ load, today, canEdit }: { load: V3PresenceLoad; today: string; canEdit: boolean }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [lundi, setLundi] = useState(lundiDe(today));
  const [form, setForm] = useState<V3PresenceInput | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const jours = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(lundi, i)), [lundi]);
  const dimanche = jours[6]!;
  const semaine = useMemo(
    () =>
      load.presences
        .filter((p) => p.dateArrivee <= dimanche && (!p.dateDepart || p.dateDepart >= lundi))
        .sort((a, b) => a.dateArrivee.localeCompare(b.dateArrivee) || a.nom.localeCompare(b.nom, "fr")),
    [load.presences, lundi, dimanche],
  );
  const staff = semaine.filter((p) => p.type === "staff");
  const joueurs = semaine.filter((p) => p.type === "joueur");
  // Une personne absente toute la semaine (compétition) reste visible mais n'est pas comptée présente.
  const presentsSemaine = (l: V3Presence[]) => l.filter((p) => jours.some((d) => v3PresentLe(p, d))).length;
  const enCompetition = (load.competitions ?? []).filter((c) => c.debut <= dimanche && (c.fin === null || c.fin >= lundi));
  const parJour = jours.map((d) => ({
    d,
    staff: staff.filter((p) => v3PresentLe(p, d)).length,
    joueurs: joueurs.filter((p) => v3PresentLe(p, d)).length,
  }));
  const maxJour = Math.max(1, ...parJour.map((j) => j.staff + j.joueurs));
  const arrivees = semaine.filter((p) => p.dateArrivee >= lundi && p.dateArrivee <= dimanche);
  const departs = semaine.filter((p) => p.dateDepart && p.dateDepart >= lundi && p.dateDepart <= dimanche);
  const estSemaineCourante = jours.includes(today);

  function notifier(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  }

  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setPending(true);
    const r = await savePresenceAction(form);
    setPending(false);
    if (!r.ok) return notifier(r.error ?? "Erreur.");
    setForm(null);
    notifier("Présence enregistrée ✓");
    startTransition(() => router.refresh());
  }

  async function supprimer(id: string) {
    if (!window.confirm("Supprimer cette présence ?")) return;
    const r = await deletePresenceAction(id);
    if (!r.ok) return notifier(r.error ?? "Erreur.");
    setForm(null);
    notifier("Présence supprimée");
    startTransition(() => router.refresh());
  }

  function editer(p: V3Presence) {
    if (!canEdit) return;
    if (p.source === "lettre" || p.source === "billet") {
      notifier("Période issue d'une lettre d'hébergement ou d'un billet : elle se modifie dans Logistique.");
      return;
    }
    setForm({
      id: p.id,
      type: p.type,
      personneId: p.joueurId ?? p.entraineurId ?? "",
      nomLibre: p.nomLibre ?? "",
      fonction: p.fonction ?? "",
      dateArrivee: p.dateArrivee,
      dateDepart: p.dateDepart ?? "",
      note: p.note ?? "",
    });
  }

  const ligne = (p: V3Presence) => {
    // Les jours d'absence en compétition restent simplement vides : le détail est dans la section du bas.
    const etat = jours.map((d) => (v3PresentLe(p, d) ? "p" : ""));
    const runs: { kind: "p"; a: number; b: number }[] = [];
    etat.forEach((e, i) => {
      if (!e) return;
      const last = runs[runs.length - 1];
      if (last && last.kind === e && last.b === i - 1) last.b = i;
      else runs.push({ kind: "p", a: i, b: i });
    });
    const continueAvant = p.dateArrivee < lundi;
    const continueApres = !p.dateDepart || p.dateDepart > dimanche;
    let premierPresent = true;
    return (
      <button key={p.id} type="button" className="prs-row" onClick={() => editer(p)} disabled={!canEdit}>
        <span className="prs-row-who">
          <Avatar p={p} />
          <span className="prs-row-txt">
            <strong>{p.nom}</strong>
            <small>
              {p.type === "staff" ? p.fonction ?? "Staff" : p.categorie ?? "Joueur"}
            </small>
          </span>
        </span>
        <span className="prs-row-track">
          {jours.map((d) => (
            <i key={d} className={`prs-cell${d === today ? " is-today" : ""}`} />
          ))}
          {runs.map((r) => {
            const gauche = r.a === 0 && continueAvant;
            const droite = r.b === 6 && continueApres;
            const texte = premierPresent ? v3Periode(p) : "";
            premierPresent = false;
            return (
              <span
                key={`${r.kind}-${r.a}`}
                className={`prs-bar prs-bar-${p.type}${gauche ? " cont-l" : ""}${droite ? " cont-r" : ""}`}
                style={{ left: `calc(${(r.a / 7) * 100}% + 2px)`, width: `calc(${((r.b - r.a + 1) / 7) * 100}% - 4px)` }}
                title={v3Periode(p)}
              >
                <span className="prs-bar-txt">{texte}</span>
              </span>
            );
          })}
        </span>
      </button>
    );
  };

  return (
    <div className="prs">
      <div className="prs-head">
        <div>
          <h1 className="v3-h1">Effectif</h1>
          <p className="v3-lead mb-0">Coachs, staff et joueurs présents au Centre National</p>
        </div>
        {canEdit ? (
          <button type="button" className="v3-btn v3-btn-primary" onClick={() => setForm(VIDE("staff", estSemaineCourante ? today : lundi))}>
            + Ajouter
          </button>
        ) : null}
      </div>

      <div className="prs-weekbar">
        <button type="button" className="prs-nav" onClick={() => setLundi(addDays(lundi, -7))} aria-label="Semaine précédente">
          ‹
        </button>
        <div className="prs-weekbar-mid">
          <small>{estSemaineCourante ? "Cette semaine" : "Semaine"}</small>
          <strong>{titreSemaine(lundi)}</strong>
        </div>
        <button type="button" className="prs-nav" onClick={() => setLundi(addDays(lundi, 7))} aria-label="Semaine suivante">
          ›
        </button>
      </div>
      {!estSemaineCourante ? (
        <button type="button" className="prs-back" onClick={() => setLundi(lundiDe(today))}>
          Revenir à cette semaine
        </button>
      ) : null}

      {load.error ? <p className="v3-field-error">{load.error}</p> : null}

      <section className="prs-kpis">
        <div className="prs-kpi prs-kpi-staff">
          <span>Coachs & staff</span>
          <strong>{presentsSemaine(staff)}</strong>
          <small>présents cette semaine</small>
        </div>
        <div className="prs-kpi prs-kpi-joueur">
          <span>Joueurs</span>
          <strong>{presentsSemaine(joueurs)}</strong>
          <small>présents cette semaine</small>
        </div>
        <div className="prs-kpi">
          <span>Arrivées</span>
          <strong>{arrivees.length}</strong>
          <small>cette semaine</small>
        </div>
        <div className="prs-kpi">
          <span>Départs</span>
          <strong>{departs.length}</strong>
          <small>cette semaine</small>
        </div>
      </section>

      <section className="prs-days" aria-label="Présents par jour">
        {parJour.map((j) => (
          <div key={j.d} className={`prs-day${j.d === today ? " is-today" : ""}`}>
            <span className="prs-day-bars">
              <i className="prs-day-joueur" style={{ height: `${(j.joueurs / maxJour) * 100}%` }} />
              <i className="prs-day-staff" style={{ height: `${(j.staff / maxJour) * 100}%` }} />
            </span>
            <strong>{j.staff + j.joueurs}</strong>
            <small>
              {JOURS[parse(j.d).getDay()]} {parse(j.d).getDate()}
            </small>
          </div>
        ))}
      </section>

      <section className="prs-board">
        <div className="prs-board-head">
          <span />
          <span className="prs-board-days">
            {jours.map((d) => (
              <span key={d} className={d === today ? "is-today" : ""}>
                {JOURS[parse(d).getDay()]}
                <b>{parse(d).getDate()}</b>
              </span>
            ))}
          </span>
        </div>
        <div className="prs-group">
          <h2>
            <i className="prs-dot-staff" /> Coachs & staff <em>{presentsSemaine(staff)}</em>
          </h2>
          {staff.length ? staff.map(ligne) : <p className="prs-empty">Aucun coach ni staff cette semaine.</p>}
        </div>
        <div className="prs-group">
          <h2>
            <i className="prs-dot-joueur" /> Joueurs <em>{presentsSemaine(joueurs)}</em>
          </h2>
          {joueurs.length ? joueurs.map(ligne) : <p className="prs-empty">Aucun joueur cette semaine.</p>}
        </div>
      </section>

      {arrivees.length || departs.length ? (
        <section className="prs-moves">
          <div className="prs-move">
            <h3>Arrivées</h3>
            {arrivees.length ? (
              arrivees.map((p) => (
                <span key={p.id} className="prs-chip">
                  <b>{v3DateCourte(p.dateArrivee)}</b> {p.nom}
                </span>
              ))
            ) : (
              <small className="prs-muted">Aucune</small>
            )}
          </div>
          <div className="prs-move">
            <h3>Départs</h3>
            {departs.length ? (
              departs.map((p) => (
                <span key={p.id} className="prs-chip">
                  <b>{v3DateCourte(p.dateDepart)}</b> {p.nom}
                </span>
              ))
            ) : (
              <small className="prs-muted">Aucun</small>
            )}
          </div>
        </section>
      ) : null}

      {enCompetition.length ? (
        <section className="prs-comp" aria-label="Joueurs en compétition">
          <h3>🌍 En compétition cette semaine</h3>
          {enCompetition.map((c) => (
            <div key={c.deplacementId} className="prs-comp-ligne">
              <strong>{c.joueurNom}</strong>
              <span>
                {COMP_STATUT_LABELS[c.statut]} · {c.destination}
              </span>
              <small>
                {c.motif} · retour {c.retourConfirme ? "confirmé" : "prévu"} le {compDate(c.retourConfirme ?? c.retourPrevu)}
              </small>
            </div>
          ))}
        </section>
      ) : null}

      {form ? (
        <div className="v3-modal-backdrop" role="dialog" aria-modal="true" onClick={() => setForm(null)}>
          <form className="v3-modal heb-modal" onClick={(e) => e.stopPropagation()} onSubmit={(e) => void enregistrer(e)}>
            <div className="v3-modal-head">
              <strong>{form.id ? "Modifier la présence" : "Nouvelle présence"}</strong>
              <button type="button" className="v3-btn v3-btn-ghost" onClick={() => setForm(null)}>
                Fermer
              </button>
            </div>
            <div className="heb-seg" role="group" aria-label="Type">
              {(["staff", "joueur"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  data-active={form.type === t ? "true" : "false"}
                  onClick={() => setForm({ ...form, type: t, personneId: "", fonction: t === "staff" ? form.fonction || "Coach" : "" })}
                >
                  {t === "staff" ? "Coach / staff" : "Joueur"}
                </button>
              ))}
            </div>
            <label className="heb-label">Personne</label>
            <select className="v3-input" value={form.personneId} onChange={(e) => setForm({ ...form, personneId: e.target.value })}>
              <option value="">— Autre (saisie libre) —</option>
              {(form.type === "staff" ? load.staffOptions : load.joueursOptions).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.nom}
                </option>
              ))}
            </select>
            {!form.personneId ? (
              <input className="v3-input" placeholder="Nom et prénom" value={form.nomLibre} onChange={(e) => setForm({ ...form, nomLibre: e.target.value })} />
            ) : null}
            {form.type === "staff" ? (
              <>
                <label className="heb-label">Fonction</label>
                <input className="v3-input" value={form.fonction} onChange={(e) => setForm({ ...form, fonction: e.target.value })} placeholder="Coach, préparateur physique, kiné…" />
              </>
            ) : null}
            <div className="heb-row">
              <div>
                <label className="heb-label">Arrivée</label>
                <input className="v3-input" type="date" value={form.dateArrivee} onChange={(e) => setForm({ ...form, dateArrivee: e.target.value })} required />
              </div>
              <div>
                <label className="heb-label">Départ (si connu)</label>
                <input className="v3-input" type="date" value={form.dateDepart} onChange={(e) => setForm({ ...form, dateDepart: e.target.value })} />
              </div>
            </div>
            <label className="heb-label">Note</label>
            <input className="v3-input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Optionnel (vol, billet…)" />
            <button type="submit" className="v3-btn v3-btn-primary heb-submit" disabled={pending}>
              {pending ? "Enregistrement…" : "Enregistrer"}
            </button>
            {form.id ? (
              <button type="button" className="v3-btn v3-btn-ghost heb-danger" onClick={() => void supprimer(form.id!)}>
                Supprimer cette présence
              </button>
            ) : null}
          </form>
        </div>
      ) : null}
      {toast ? <div className="heb-toast">{toast}</div> : null}
    </div>
  );
}
