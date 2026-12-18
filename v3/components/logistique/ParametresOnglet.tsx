"use client";

import { useState } from "react";
import { saveEtablissementAction, saveMessagerieAction, saveSignatureAction, type LogEtablissementInput } from "@/v3/lib/logistique-actions";
import { logDH, type LogEtablissement } from "@/v3/lib/logistique-types";
import type { LogCtx } from "./LogistiqueView";
import { Champ, Feuille, MUTED, Section, VERT } from "./ui";

const depuis = (e: LogEtablissement | null): LogEtablissementInput => ({
  id: e?.id ?? null,
  nom: e?.nom ?? "",
  ville: e?.ville ?? "",
  adresse: e?.adresse ?? "",
  destinataire: e?.destinataire ?? "",
  email: e?.email ?? "",
  telephone: e?.telephone ?? "",
  contact: e?.contact ?? "",
  tarifDefaut: e?.tarifDefaut ?? 500,
  actif: e?.actif ?? true,
});

export function ParametresOnglet({ load, rafraichir }: LogCtx) {
  const [etab, setEtab] = useState<LogEtablissementInput | null>(null);
  const [mail, setMail] = useState({ fournisseur: load.messagerie.fournisseur ?? "", adresse: load.messagerie.adresse ?? "", filtre: load.messagerie.filtre ?? "" });
  const [sig, setSig] = useState(load.signature);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  async function run(p: Promise<{ ok: boolean; error: string | null }>, ok: string) {
    const r = await p;
    setMsg(r.ok ? { ok: true, t: ok } : { ok: false, t: r.error ?? "Erreur." });
    if (r.ok) rafraichir();
    return r.ok;
  }

  return (
    <div className="lg-stack">
      {msg ? <p className={msg.ok ? "lg-ok" : "lg-erreur"}>{msg.t}</p> : null}
      <Section
        titre="Établissements d'hébergement"
        action={
          <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setEtab(depuis(null))}>
            ＋ Ajouter
          </button>
        }
      >
        <div className="lg-liste">
          {load.etablissements.map((e) => (
            <button key={e.id} type="button" className="lg-row lg-row-btn" onClick={() => setEtab(depuis(e))}>
              <span className="lg-avatar lg-avatar-txt is-staff" style={{ width: 34, height: 34 }}>
                🏨
              </span>
              <div className="lg-row-main">
                <strong>{e.nom}</strong>
                <span>
                  {[e.ville, e.email, `${logDH(e.tarifDefaut)} / nuit`].filter(Boolean).join(" · ")}
                </span>
              </div>
              <span className="lg-chip" style={{ background: e.actif ? "#dcfce7" : "#f1f5f9", color: e.actif ? VERT : MUTED }}>
                {e.actif ? "Actif" : "Inactif"}
              </span>
            </button>
          ))}
        </div>
      </Section>

      <Section titre="Messagerie des billets d'avion">
        <p className="lg-info">
          {load.messagerie.connectee ? (
            <>Connectée en lecture seule à {load.messagerie.adresse}. {load.messagerie.note}</>
          ) : (
            <>
              Boîte Google <b>s.abderrazzaq@frmt.ma</b>. Seuls les e-mails Zalagh Voyages sont lus, puis proposés à validation. Aucun e-mail n'est envoyé, déplacé ou supprimé.
            </>
          )}
        </p>
        <div className="lg-grille-3">
          <Champ label="Fournisseur">
            <select className="v3-input" value={mail.fournisseur} onChange={(e) => setMail({ ...mail, fournisseur: e.target.value })}>
              <option value="">— À choisir —</option>
              <option value="gmail">Gmail / Google Workspace</option>
              <option value="outlook">Outlook / Microsoft 365</option>
              <option value="imap">Autre (IMAP)</option>
            </select>
          </Champ>
          <Champ label="Adresse e-mail">
            <input type="email" className="v3-input" value={mail.adresse} onChange={(e) => setMail({ ...mail, adresse: e.target.value })} placeholder="billets@…" />
          </Champ>
          <Champ label="Filtre de recherche">
            <input className="v3-input" value={mail.filtre} onChange={(e) => setMail({ ...mail, filtre: e.target.value })} />
          </Champ>
        </div>
        <div className="lg-ligne-actions">
          <a className="v3-btn v3-btn-ghost v3-btn-compact" href="/auth/gmail/start" aria-disabled={!load.messagerie.oauthPret} style={load.messagerie.oauthPret ? undefined : { pointerEvents: "none", opacity: 0.55 }}>
            {load.messagerie.connectee ? "Reconnecter Gmail" : "Connecter Gmail"}
          </a>
          <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={() => void run(saveMessagerieAction(mail), "Préférences enregistrées.")}>
            Enregistrer
          </button>
        </div>
      </Section>

      <Section titre="Signature des lettres officielles">
        <div className="lg-grille-2">
          <Champ label="Signataire">
            <input className="v3-input" value={sig.nom} onChange={(e) => setSig({ ...sig, nom: e.target.value })} />
          </Champ>
          <Champ label="Titre">
            <input className="v3-input" value={sig.titre} onChange={(e) => setSig({ ...sig, titre: e.target.value })} />
          </Champ>
        </div>
        <div className="lg-ligne-actions">
          <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={() => void run(saveSignatureAction(sig), "Signature enregistrée.")}>
            Enregistrer
          </button>
        </div>
        <p className="lg-muted" style={{ margin: 0 }}>
          Modèle officiel FRMT : logo, double filet vert et rouge, cachet et pied de page Casablanca / Rabat.
        </p>
      </Section>

      <Section titre="Confidentialité">
        <p className="lg-info" style={{ margin: 0 }}>
          Cet espace, vos lettres, vos billets et cette configuration sont réservés au compte s.abderrazzaq (contrôle serveur et base de données). Les autres comptes continuent de voir l'Effectif et l'Hébergement selon leurs permissions, sans accès à ces outils.
        </p>
      </Section>

      {etab ? (
        <Feuille
          titre={etab.id ? "Établissement" : "Nouvel établissement"}
          onClose={() => setEtab(null)}
          pied={
            <div className="lg-pied-actions">
              <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setEtab(null)}>
                Annuler
              </button>
              <button
                type="button"
                className="v3-btn v3-btn-primary v3-btn-compact"
                onClick={async () => {
                  if (await run(saveEtablissementAction(etab), "Établissement enregistré.")) setEtab(null);
                }}
              >
                Enregistrer
              </button>
            </div>
          }
        >
          <div className="lg-grille-2">
            <Champ label="Nom">
              <input className="v3-input" value={etab.nom} onChange={(e) => setEtab({ ...etab, nom: e.target.value })} />
            </Champ>
            <Champ label="Ligne destinataire (lettre)" aide="Ex. CLUB DE L'AGRICULTURE">
              <input className="v3-input" value={etab.destinataire} onChange={(e) => setEtab({ ...etab, destinataire: e.target.value })} />
            </Champ>
            <Champ label="Ville">
              <input className="v3-input" value={etab.ville} onChange={(e) => setEtab({ ...etab, ville: e.target.value })} />
            </Champ>
            <Champ label="Tarif par nuitée (DH)">
              <input type="number" className="v3-input" value={etab.tarifDefaut} onChange={(e) => setEtab({ ...etab, tarifDefaut: Number(e.target.value) })} />
            </Champ>
            <Champ label="E-mail réservations">
              <input type="email" className="v3-input" value={etab.email} onChange={(e) => setEtab({ ...etab, email: e.target.value })} />
            </Champ>
            <Champ label="Téléphone">
              <input className="v3-input" value={etab.telephone} onChange={(e) => setEtab({ ...etab, telephone: e.target.value })} />
            </Champ>
            <Champ label="Contact">
              <input className="v3-input" value={etab.contact} onChange={(e) => setEtab({ ...etab, contact: e.target.value })} />
            </Champ>
            <Champ label="Adresse">
              <input className="v3-input" value={etab.adresse} onChange={(e) => setEtab({ ...etab, adresse: e.target.value })} />
            </Champ>
          </div>
          <label className="lg-case">
            <input type="checkbox" checked={etab.actif} onChange={(e) => setEtab({ ...etab, actif: e.target.checked })} />
            <span>Actif (proposé dans les nouvelles lettres)</span>
          </label>
        </Feuille>
      ) : null}
    </div>
  );
}
