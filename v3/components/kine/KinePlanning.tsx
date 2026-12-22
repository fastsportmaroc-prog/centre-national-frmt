"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { addDaysISO } from "@/v3/lib/creneau";
import { v3FormatJourLong, v3TodayISO } from "@/v3/lib/format";
import { checkConflitsRdvAction, chargerPlanningKineAction, saveRdvAction, statutRdvAction } from "@/v3/lib/kine-actions";
import type { KineRdv } from "@/v3/lib/kine-types";
import type { V3Personne } from "@/v3/lib/programme-types";

type Props = { joueurs: V3Personne[]; dateInitiale: string; canEdit: boolean };

const fin = (h: string, d: number) => {
  const [hh, mm] = h.split(":").map(Number);
  const t = (hh ?? 0) * 60 + (mm ?? 0) + d;
  return `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

export function KinePlanning({ joueurs, dateInitiale, canEdit }: Props) {
  const [date, setDate] = useState(dateInitiale);
  const [rdvs, setRdvs] = useState<KineRdv[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [form, setForm] = useState<{ edit: KineRdv | null } | null>(null);
  const [pending, start] = useTransition();

  const charger = useCallback(async (d: string) => {
    const r = await chargerPlanningKineAction(d);
    setRdvs(r.rdvs);
    setErreur(r.error);
  }, []);
  useEffect(() => { void charger(date); }, [date, charger]);

  function act(fn: () => Promise<{ ok: boolean; error: string | null }>) {
    start(async () => {
      const r = await fn();
      if (!r.ok) setErreur(r.error);
      await charger(date);
    });
  }

  return (
    <div>
      <h1 className="v3-h1">Planning des soins</h1>
      <div className="v3-prog-nav">
        <button type="button" className="v3-icon-btn" aria-label="Jour précédent" onClick={() => setDate(addDaysISO(date, -1))}>‹</button>
        <p className="v3-prog-title">{v3FormatJourLong(date)}</p>
        <button type="button" className="v3-icon-btn" aria-label="Jour suivant" onClick={() => setDate(addDaysISO(date, 1))}>›</button>
        {date !== v3TodayISO() ? <button type="button" className="v3-today-link" onClick={() => setDate(v3TodayISO())}>Aujourd&apos;hui</button> : null}
      </div>
      {erreur ? <p className="v3-field-error">{erreur}</p> : null}
      {canEdit ? <button type="button" className="v3-btn v3-btn-primary" onClick={() => setForm({ edit: null })}>＋ Rendez-vous</button> : null}
      {!rdvs.length ? <p className="v3-day-empty">Aucun rendez-vous ce jour-là.</p> : null}
      <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
        {rdvs.map((r) => (
          <div key={r.id} className={`v3-seance${r.statut === "annule" ? " v3-seance-annulee" : ""}`}>
            <div className="v3-seance-body" style={{ padding: 12 }}>
              <p className="v3-seance-time">{r.heureDebut} – {fin(r.heureDebut, r.dureeMinutes)} · {r.dureeMinutes} min</p>
              <p className="v3-seance-axe">{r.joueurNom}{r.statut === "effectue" ? " · ✅ effectué" : r.statut === "annule" ? " · annulé" : ""}</p>
              {r.observation ? <p className="v3-seance-meta">{r.observation}</p> : null}
              {canEdit && r.statut !== "annule" ? (
                <div className="v3-chips" style={{ marginTop: 8 }}>
                  {r.statut === "prevu" ? <button type="button" className="v3-chip" disabled={pending} onClick={() => act(() => statutRdvAction(r.id, "effectue"))}>✅ Effectué</button> : <button type="button" className="v3-chip" disabled={pending} onClick={() => act(() => statutRdvAction(r.id, "prevu"))}>Remettre à prévoir</button>}
                  <button type="button" className="v3-chip" onClick={() => setForm({ edit: r })}>Modifier</button>
                  <button type="button" className="v3-chip" disabled={pending} onClick={() => { if (window.confirm("Annuler ce rendez-vous ? Le joueur sera prévenu.")) act(() => statutRdvAction(r.id, "annule")); }}>Annuler</button>
                </div>
              ) : null}
            </div>
          </div>
        ))}
      </div>
      {form ? <RdvForm joueurs={joueurs} date={date} edit={form.edit} onClose={() => setForm(null)} onSaved={(d) => { setForm(null); setDate(d); void charger(d); }} /> : null}
    </div>
  );
}

function RdvForm({ joueurs, date, edit, onClose, onSaved }: { joueurs: V3Personne[]; date: string; edit: KineRdv | null; onClose: () => void; onSaved: (d: string) => void }) {
  const [joueurId, setJoueurId] = useState(edit?.joueurId ?? "");
  const [recherche, setRecherche] = useState("");
  const [dateRdv, setDateRdv] = useState(edit?.dateRdv ?? date);
  const [heure, setHeure] = useState(edit?.heureDebut ?? "10:00");
  const [duree, setDuree] = useState(edit?.dureeMinutes ?? 30);
  const [obs, setObs] = useState(edit?.observation ?? "");
  const [alertes, setAlertes] = useState<string[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!joueurId) { setAlertes([]); return; }
    let ok = true;
    const t = window.setTimeout(() => {
      void checkConflitsRdvAction({ id: edit?.id, joueurId, dateRdv, heureDebut: heure, dureeMinutes: duree, observation: null }).then((a) => { if (ok) setAlertes(a); });
    }, 300);
    return () => { ok = false; window.clearTimeout(t); };
  }, [joueurId, dateRdv, heure, duree, edit?.id]);

  const liste = joueurs.filter((j) => `${j.prenom} ${j.nom}`.toLowerCase().includes(recherche.trim().toLowerCase())).slice(0, 80);

  return (
    <div className="v3-panel-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <form className="v3-panel" onClick={(e) => e.stopPropagation()} onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveRdvAction({ id: edit?.id, joueurId, dateRdv, heureDebut: heure, dureeMinutes: duree, observation: obs.trim() || null });
          if (!r.ok) setErreur(r.error); else onSaved(dateRdv);
        });
      }}>
        <div className="v3-modal-head">
          <h2 className="v3-h1">{edit ? "Modifier le rendez-vous" : "Nouveau rendez-vous"}</h2>
          <button type="button" className="v3-btn v3-btn-ghost" onClick={onClose}>Fermer</button>
        </div>
        {erreur ? <p className="v3-field-error">{erreur}</p> : null}
        {alertes.map((a) => <p key={a} className="v3-notice">⚠ {a}</p>)}
        <p className="v3-label mb-0">Joueur</p>
        <input className="v3-input" placeholder="Rechercher un joueur…" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
        <select className="v3-input" value={joueurId} onChange={(e) => setJoueurId(e.target.value)} required size={joueurId ? 1 : 5}>
          <option value="">— choisir —</option>
          {liste.map((j) => <option key={j.id} value={j.id}>{j.prenom} {j.nom.toUpperCase()}</option>)}
          {joueurId && !liste.some((j) => j.id === joueurId) ? <option value={joueurId}>{edit?.joueurNom}</option> : null}
        </select>
        <p className="v3-label mb-0">Date</p>
        <input className="v3-input" type="date" value={dateRdv} onChange={(e) => setDateRdv(e.target.value)} required />
        <p className="v3-label mb-0">Heure et durée</p>
        <div style={{ display: "flex", gap: 8 }}>
          <input className="v3-input" type="time" value={heure} onChange={(e) => setHeure(e.target.value)} required />
          <select className="v3-input" value={duree} onChange={(e) => setDuree(Number(e.target.value))}>
            {[15, 20, 30, 45, 60, 90].map((d) => <option key={d} value={d}>{d} min</option>)}
          </select>
        </div>
        <p className="v3-label mb-0">Observation (facultative)</p>
        <textarea className="v3-input" rows={2} value={obs} onChange={(e) => setObs(e.target.value)} />
        <div className="v3-panel-actions">
          <button type="submit" className="v3-btn v3-btn-primary" disabled={pending || !joueurId}>{pending ? "Enregistrement…" : "Enregistrer"}</button>
        </div>
      </form>
    </div>
  );
}
