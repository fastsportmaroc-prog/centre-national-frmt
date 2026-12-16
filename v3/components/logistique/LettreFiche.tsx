"use client";

import { useEffect, useState } from "react";
import {
  changerStatutLettreAction,
  marquerEnvoyeeAction,
  modifierDepartLigneAction,
  pdfLettreAction,
  statutLigneAction,
  supprimerBrouillonAction,
} from "@/v3/lib/logistique-actions";
import {
  logDate,
  logDH,
  logMontantLigne,
  logNuits,
  logStatutAffiche,
  type LogEtablissement,
  type LogLettre,
  type LogStatutLettre,
} from "@/v3/lib/logistique-types";
import { Avatar, Feuille, MUTED, ROUGE, StatutChip, telechargerBase64, urlBase64, VERT } from "./ui";

export function LettreFiche({
  lettre,
  etablissement,
  today,
  apercuInitial,
  onClose,
  onEdit,
  onChanged,
}: {
  lettre: LogLettre;
  etablissement: LogEtablissement | null;
  today: string;
  apercuInitial: boolean;
  onClose: () => void;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const [pending, setPending] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pdf, setPdf] = useState<{ url: string; base64: string; filename: string } | null>(null);
  const [prolonger, setProlonger] = useState<{ id: string; date: string } | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [email, setEmail] = useState(lettre.emailDestinataire ?? etablissement?.email ?? "");
  const statutAff = logStatutAffiche(lettre, today);
  const actives = lettre.lignes.filter((l) => l.statut === "active");
  const totalNuits = actives.reduce((s, l) => s + logNuits(l.dateArrivee, l.dateDepart), 0);
  const total = actives.reduce((s, l) => s + logMontantLigne(l), 0);
  const transmise = lettre.statut !== "brouillon" && lettre.statut !== "annulee";

  async function genererPdf(): Promise<{ base64: string; filename: string } | null> {
    setPending("pdf");
    setMsg(null);
    const r = await pdfLettreAction(lettre.id);
    setPending(null);
    if (!r.ok || !r.base64 || !r.filename) {
      setMsg({ ok: false, t: r.error ?? "PDF impossible." });
      return null;
    }
    if (pdf?.url) URL.revokeObjectURL(pdf.url);
    setPdf({ url: urlBase64(r.base64), base64: r.base64, filename: r.filename });
    return { base64: r.base64, filename: r.filename };
  }

  useEffect(() => {
    if (apercuInitial) void genererPdf();
    return () => {
      if (pdf?.url) URL.revokeObjectURL(pdf.url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function statut(s: LogStatutLettre, confirmer?: string) {
    if (confirmer && !window.confirm(confirmer)) return;
    setPending(s);
    setMsg(null);
    const r = await changerStatutLettreAction(lettre.id, s);
    setPending(null);
    setMsg(r.ok ? { ok: true, t: "Statut mis à jour — Hébergement et Effectif synchronisés." } : { ok: false, t: r.error ?? "Erreur." });
    if (r.ok) onChanged();
  }

  async function envoyer() {
    const doc = pdf ?? (await genererPdf());
    if (!doc) return;
    telechargerBase64(doc.base64, doc.filename);
    const sujet = `Lettre de réservation d'hébergement ${lettre.reference} – FRMT Centre National de Tennis`;
    const corps = [
      "Bonjour,",
      "",
      `Veuillez trouver ci-jointe notre lettre de réservation d'hébergement ${lettre.reference} (${actives.length} personne${actives.length > 1 ? "s" : ""}, ${totalNuits} nuitée${totalNuits > 1 ? "s" : ""}).`,
      "",
      "Nous vous remercions de bien vouloir nous confirmer la réservation.",
      "",
      "Cordialement,",
      "Saad ABDERRAZZAQ",
      "Coordinateur opérationnel – Centre National de Tennis, FRMT",
    ].join("\n");
    window.location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps)}`;
    setPending("envoi");
    const r = await marquerEnvoyeeAction(lettre.id, email);
    setPending(null);
    setEnvoi(false);
    setMsg(r.ok ? { ok: true, t: "PDF téléchargé et e-mail préparé : joignez le PDF puis envoyez. Lettre marquée « Envoyée »." } : { ok: false, t: r.error ?? "Erreur." });
    if (r.ok) onChanged();
  }

  async function appliquerProlongation() {
    if (!prolonger) return;
    setPending("prolonger");
    const r = await modifierDepartLigneAction(prolonger.id, prolonger.date);
    setPending(null);
    setProlonger(null);
    setMsg(r.ok ? { ok: true, t: "Séjour mis à jour partout (Hébergement, Effectif)." } : { ok: false, t: r.error ?? "Erreur." });
    if (r.ok) onChanged();
  }

  async function ligneStatut(id: string, s: "active" | "annulee") {
    if (s === "annulee" && !window.confirm("Annuler la réservation de cette personne ?")) return;
    setPending(id);
    const r = await statutLigneAction(id, s);
    setPending(null);
    setMsg(r.ok ? { ok: true, t: s === "annulee" ? "Réservation annulée." : "Réservation réactivée." } : { ok: false, t: r.error ?? "Erreur." });
    if (r.ok) onChanged();
  }

  async function supprimer() {
    if (!window.confirm("Supprimer définitivement ce brouillon ?")) return;
    const r = await supprimerBrouillonAction(lettre.id);
    if (!r.ok) {
      setMsg({ ok: false, t: r.error ?? "Erreur." });
      return;
    }
    onChanged();
    onClose();
  }

  const B = ({ id, children, onClick, primaire, danger, disabled }: { id: string; children: React.ReactNode; onClick: () => void; primaire?: boolean; danger?: boolean; disabled?: boolean }) => (
    <button
      type="button"
      className={`v3-btn ${primaire ? "v3-btn-primary" : "v3-btn-ghost"} v3-btn-compact`}
      style={danger ? { color: ROUGE } : undefined}
      onClick={onClick}
      disabled={Boolean(pending) || disabled}
    >
      {pending === id ? "…" : children}
    </button>
  );

  return (
    <Feuille
      large
      titre={`Lettre ${lettre.reference}`}
      sousTitre={`${etablissement?.nom ?? "Établissement"} · ${logDate(lettre.dateLettre)}${lettre.importee ? " · reprise de l'historique" : ""}`}
      onClose={onClose}
      pied={
        <div className="lg-pied-actions lg-wrap">
          {lettre.statut === "brouillon" ? (
            <>
              <B id="suppr" danger onClick={() => void supprimer()} disabled={lettre.importee}>
                Supprimer
              </B>
              <B id="edit" onClick={onEdit}>
                Modifier
              </B>
              <B id="validee" primaire onClick={() => void statut("validee", "Valider la lettre ? Les séjours seront transmis à l'Hébergement et les présences prévisionnelles à l'Effectif.")}>
                Valider la lettre
              </B>
            </>
          ) : null}
          {lettre.statut === "validee" ? (
            <>
              <B id="brouillon" onClick={() => void statut("brouillon", "Repasser en brouillon ? Les séjours et présences créés par cette lettre seront retirés.")}>
                Repasser en brouillon
              </B>
              <B id="edit" onClick={onEdit}>
                Modifier
              </B>
              <B id="envoi" primaire onClick={() => setEnvoi(true)}>
                Envoyer par e-mail
              </B>
            </>
          ) : null}
          {lettre.statut === "envoyee" ? (
            <>
              <B id="edit" onClick={onEdit}>
                Modifier
              </B>
              <B id="confirmee" primaire onClick={() => void statut("confirmee")}>
                Réservation confirmée
              </B>
            </>
          ) : null}
          {lettre.statut === "confirmee" ? (
            <B id="edit" onClick={onEdit}>
              Modifier
            </B>
          ) : null}
          {transmise ? (
            <B id="annulee" danger onClick={() => void statut("annulee", "Annuler toute la lettre ? Les présences prévisionnelles seront retirées ; les séjours non facturés aussi.")}>
              Annuler la lettre
            </B>
          ) : null}
          {lettre.statut === "annulee" ? (
            <B id="brouillon" onClick={() => void statut("brouillon")}>
              Rouvrir en brouillon
            </B>
          ) : null}
        </div>
      }
    >
      <div className="lg-fiche-top">
        <StatutChip statut={statutAff} />
        <span style={{ color: MUTED, fontSize: 13 }}>
          {actives.length} personne{actives.length > 1 ? "s" : ""} · {totalNuits} nuitée{totalNuits > 1 ? "s" : ""} · prévisionnel <b style={{ color: "#122d47" }}>{logDH(total)}</b>
        </span>
      </div>
      {lettre.statut === "brouillon" ? (
        <p className="lg-info">Brouillon : cette lettre n'alimente ni l'Hébergement ni l'Effectif. Validez-la quand elle est prête.</p>
      ) : null}
      {msg ? <p className={msg.ok ? "lg-ok" : "lg-erreur"}>{msg.t}</p> : null}

      <div className="lg-pdf-barre">
        <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => void genererPdf()} disabled={Boolean(pending)}>
          {pending === "pdf" ? "Génération…" : pdf ? "Actualiser l'aperçu" : "👁 Prévisualiser la lettre"}
        </button>
        {pdf ? (
          <>
            <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => telechargerBase64(pdf.base64, pdf.filename)}>
              ⬇ Télécharger le PDF
            </button>
            <a className="v3-btn v3-btn-ghost v3-btn-compact lg-lien-btn" href={pdf.url} target="_blank" rel="noreferrer">
              Ouvrir en plein écran
            </a>
          </>
        ) : null}
      </div>
      {pdf ? <iframe className="lg-pdf" src={`${pdf.url}#view=FitH`} title={`Aperçu ${lettre.reference}`} /> : null}

      {envoi ? (
        <div className="lg-nouvelle">
          <p className="lg-section-titre">Envoyer la lettre</p>
          <p className="lg-info">
            La messagerie n'est pas encore connectée : le PDF est téléchargé et un e-mail prêt à envoyer s'ouvre dans votre messagerie. Joignez-y le PDF.
          </p>
          <label className="lg-champ">
            <span className="lg-champ-label">Destinataire</span>
            <input type="email" className="v3-input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="reservation@…" />
          </label>
          <div className="lg-ligne-actions">
            <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setEnvoi(false)}>
              Annuler
            </button>
            <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={() => void envoyer()} disabled={Boolean(pending)}>
              Télécharger et préparer l'e-mail
            </button>
          </div>
        </div>
      ) : null}

      <p className="lg-section-titre" style={{ marginTop: 6 }}>
        Personnes
      </p>
      <div className="lg-liste">
        {lettre.lignes.map((l) => {
          const nuits = logNuits(l.dateArrivee, l.dateDepart);
          return (
            <div key={l.id} className={`lg-row ${l.statut === "annulee" ? "is-annulee" : ""}`}>
              <Avatar nom={l.nom} photoUrl={l.photoUrl} type={l.beneficiaireType} />
              <div className="lg-row-main">
                <strong>{l.nom}</strong>
                <span>
                  {l.qualite ?? (l.beneficiaireType === "joueur" ? "Joueur" : "Staff")} · {logDate(l.dateArrivee)} → {logDate(l.dateDepart)} · {nuits} nuit{nuits > 1 ? "s" : ""} ·{" "}
                  {l.typeChambre === "double" ? "chambre double" : "chambre individuelle"}
                </span>
                {l.factureId ? <span style={{ color: VERT }}>Facturé</span> : null}
              </div>
              <div className="lg-row-side">
                <b>{logDH(logMontantLigne(l))}</b>
                {transmise && l.statut === "active" ? (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                    <button type="button" className="lg-lien" onClick={() => setProlonger({ id: l.id, date: l.dateDepart })}>
                      Prolonger / modifier
                    </button>
                    <button type="button" className="lg-lien" style={{ color: ROUGE }} onClick={() => void ligneStatut(l.id, "annulee")} disabled={pending === l.id}>
                      Annuler
                    </button>
                  </div>
                ) : null}
                {transmise && l.statut === "annulee" ? (
                  <button type="button" className="lg-lien" onClick={() => void ligneStatut(l.id, "active")}>
                    Réactiver
                  </button>
                ) : null}
              </div>
              {prolonger?.id === l.id ? (
                <div className="lg-prolonger">
                  <label className="lg-champ">
                    <span className="lg-champ-label">Nouvelle date de départ</span>
                    <input type="date" className="v3-input" value={prolonger.date} min={l.dateArrivee} onChange={(e) => setProlonger({ id: l.id, date: e.target.value })} />
                  </label>
                  <span style={{ fontSize: 13, color: MUTED }}>
                    {logNuits(l.dateArrivee, prolonger.date)} nuit(s) · {logDH(logMontantLigne({ ...l, dateDepart: prolonger.date }))}
                  </span>
                  <div className="lg-ligne-actions">
                    <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setProlonger(null)}>
                      Annuler
                    </button>
                    <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={() => void appliquerProlongation()} disabled={pending === "prolonger"}>
                      Appliquer
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      {lettre.observations ? (
        <p className="lg-info">
          <b>Observations (lettre) :</b> {lettre.observations}
        </p>
      ) : null}
      {lettre.notesInternes ? (
        <p className="lg-info">
          <b>Notes internes :</b> {lettre.notesInternes}
        </p>
      ) : null}
    </Feuille>
  );
}
