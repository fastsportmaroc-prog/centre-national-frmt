"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { v3TodayISO } from "@/v3/lib/format";
import { chargerDossierAction, saveBlessureAction, saveSoinAction, statutBlessureAction, urlDocumentKineAction } from "@/v3/lib/kine-actions";
import { KINE_ZONES, type KineBlessure, type KineDossier, type KineSoin } from "@/v3/lib/kine-types";
import type { V3Personne } from "@/v3/lib/programme-types";

type Props = { joueurs: V3Personne[]; canEdit: boolean };

const jour = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

export function KineSuivi({ joueurs, canEdit }: Props) {
  const [recherche, setRecherche] = useState("");
  const [joueurId, setJoueurId] = useState("");
  const [dossier, setDossier] = useState<KineDossier | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [form, setForm] = useState<null | { type: "blessure" } | { type: "soin"; blessureId: string }>(null);
  const [pending, start] = useTransition();

  const charger = useCallback(async (id: string) => {
    const r = await chargerDossierAction(id);
    setDossier(r.error ? null : r.dossier);
    setErreur(r.error);
  }, []);
  useEffect(() => { setDossier(null); setForm(null); if (joueurId) void charger(joueurId); }, [joueurId, charger]);

  const liste = joueurs.filter((j) => `${j.prenom} ${j.nom}`.toLowerCase().includes(recherche.trim().toLowerCase())).slice(0, 80);
  const nom = joueurs.find((j) => j.id === joueurId);

  async function ouvrir(path: string) {
    const r = await urlDocumentKineAction(path, joueurId);
    if (r.url) window.open(r.url, "_blank", "noopener"); else setErreur(r.error);
  }

  const soinsDe = (id: string | null): KineSoin[] => (dossier?.soins ?? []).filter((s) => s.blessureId === id);

  return (
    <div>
      <h1 className="v3-h1">Suivi des joueurs</h1>
      <p className="v3-notice">🔒 Données médicales confidentielles — chaque consultation est tracée.</p>
      <input className="v3-input" placeholder="Rechercher un joueur…" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
      <select className="v3-input" value={joueurId} onChange={(e) => setJoueurId(e.target.value)}>
        <option value="">— choisir un joueur —</option>
        {liste.map((j) => <option key={j.id} value={j.id}>{j.prenom} {j.nom.toUpperCase()}</option>)}
        {joueurId && !liste.some((j) => j.id === joueurId) && nom ? <option value={joueurId}>{nom.prenom} {nom.nom.toUpperCase()}</option> : null}
      </select>
      {erreur ? <p className="v3-field-error">{erreur}</p> : null}

      {joueurId && dossier ? (
        <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
          {canEdit ? (
            <div className="v3-chips">
              <button type="button" className="v3-btn v3-btn-primary" onClick={() => setForm({ type: "blessure" })}>＋ Blessure</button>
              <button type="button" className="v3-btn v3-btn-ghost" onClick={() => setForm({ type: "soin", blessureId: "" })}>＋ Soin sans blessure</button>
            </div>
          ) : <p className="v3-muted">Consultation seule.</p>}

          {dossier.blessures.map((b: KineBlessure) => (
            <div key={b.id} className="v3-seance" style={{ padding: 12 }}>
              <p className="v3-seance-time">{jour(b.dateBlessure)} · {b.zone}</p>
              <p className="v3-seance-axe">{b.statut === "en_cours" ? "🟠 En cours de suivi" : "✅ Clôturée"}</p>
              {b.description ? <p>{b.description}</p> : null}
              {b.documentPath ? <button type="button" className="v3-chip" onClick={() => void ouvrir(b.documentPath!)}>📎 Document</button> : null}
              <div style={{ borderLeft: "2px solid var(--v3-border, #ddd)", paddingLeft: 10, marginTop: 8, display: "grid", gap: 6 }}>
                {soinsDe(b.id).map((s) => <SoinLigne key={s.id} s={s} onDoc={(p) => void ouvrir(p)} />)}
              </div>
              {canEdit ? (
                <div className="v3-chips" style={{ marginTop: 8 }}>
                  <button type="button" className="v3-chip" onClick={() => setForm({ type: "soin", blessureId: b.id })}>＋ Séance de traitement</button>
                  <button type="button" className="v3-chip" disabled={pending} onClick={() => start(async () => { await statutBlessureAction(b.id, b.statut === "en_cours" ? "cloturee" : "en_cours"); await charger(joueurId); })}>
                    {b.statut === "en_cours" ? "Clôturer" : "Rouvrir"}
                  </button>
                </div>
              ) : null}
            </div>
          ))}

          {soinsDe(null).length ? (
            <div className="v3-seance" style={{ padding: 12 }}>
              <p className="v3-seance-axe">Soins sans blessure particulière</p>
              <div style={{ display: "grid", gap: 6 }}>{soinsDe(null).map((s) => <SoinLigne key={s.id} s={s} onDoc={(p) => void ouvrir(p)} />)}</div>
            </div>
          ) : null}
          {!dossier.blessures.length && !dossier.soins.length ? <p className="v3-day-empty">Aucun historique pour ce joueur.</p> : null}
        </div>
      ) : null}

      {form && canEdit ? <DossierForm joueurId={joueurId} form={form} blessures={dossier?.blessures ?? []} onClose={() => setForm(null)} onSaved={() => { setForm(null); void charger(joueurId); }} /> : null}
    </div>
  );
}

function SoinLigne({ s, onDoc }: { s: KineSoin; onDoc: (path: string) => void }) {
  return (
    <div>
      <p className="v3-seance-meta"><strong>{jour(s.dateSoin)}</strong> · {s.traitement}</p>
      {s.observations ? <p className="v3-seance-meta">Évolution : {s.observations}</p> : null}
      {s.documentPath ? <button type="button" className="v3-chip" onClick={() => onDoc(s.documentPath!)}>📎 Document</button> : null}
    </div>
  );
}

function DossierForm({ joueurId, form, blessures, onClose, onSaved }: { joueurId: string; form: { type: "blessure" } | { type: "soin"; blessureId: string }; blessures: KineBlessure[]; onClose: () => void; onSaved: () => void }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const estBlessure = form.type === "blessure";
  return (
    <div className="v3-panel-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <form className="v3-panel" onClick={(e) => e.stopPropagation()} onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        fd.set("joueurId", joueurId);
        start(async () => {
          const r = estBlessure ? await saveBlessureAction(fd) : await saveSoinAction(fd);
          if (!r.ok) setErreur(r.error); else onSaved();
        });
      }}>
        <div className="v3-modal-head">
          <h2 className="v3-h1">{estBlessure ? "Nouvelle blessure" : "Nouvelle séance de soin"}</h2>
          <button type="button" className="v3-btn v3-btn-ghost" onClick={onClose}>Fermer</button>
        </div>
        {erreur ? <p className="v3-field-error">{erreur}</p> : null}
        {estBlessure ? (
          <>
            <p className="v3-label mb-0">Date</p>
            <input className="v3-input" type="date" name="dateBlessure" defaultValue={v3TodayISO()} required />
            <p className="v3-label mb-0">Zone corporelle</p>
            <select className="v3-input" name="zone" required defaultValue="">
              <option value="" disabled>— choisir —</option>
              {KINE_ZONES.map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
            <p className="v3-label mb-0">Description</p>
            <textarea className="v3-input" name="description" rows={3} />
          </>
        ) : (
          <>
            <p className="v3-label mb-0">Date</p>
            <input className="v3-input" type="date" name="dateSoin" defaultValue={v3TodayISO()} required />
            <p className="v3-label mb-0">Blessure concernée</p>
            <select className="v3-input" name="blessureId" defaultValue={(form as { blessureId: string }).blessureId}>
              <option value="">Aucune (soin sans blessure particulière)</option>
              {blessures.map((b) => <option key={b.id} value={b.id}>{b.zone} · {jour(b.dateBlessure)}</option>)}
            </select>
            <p className="v3-label mb-0">Traitement effectué</p>
            <textarea className="v3-input" name="traitement" rows={2} required />
            <p className="v3-label mb-0">Observations sur l&apos;évolution</p>
            <textarea className="v3-input" name="observations" rows={2} />
          </>
        )}
        <p className="v3-label mb-0">Document joint (facultatif — PDF, JPG, PNG)</p>
        <input className="v3-input" type="file" name="document" accept="application/pdf,image/jpeg,image/png" />
        <div className="v3-panel-actions">
          <button type="submit" className="v3-btn v3-btn-primary" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer"}</button>
        </div>
      </form>
    </div>
  );
}
