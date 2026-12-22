"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { annulerDemandeAction, creerDemandeAction, repondreDemandeAction } from "@/v3/lib/joueur-actions";
import {
  DEMANDE_STATUT_AIDE,
  DEMANDE_TYPE_EMOJI,
  DEMANDE_TYPE_LABELS,
  billetResume,
  BILLET_MODES,
  demandeOuverte,
  jrDate,
  jrHeure,
  nuitsEntre,
  hebHorsDelai,
  MOTIFS_HEB_EXCEPTION,
  MOTIFS_HEB_NORMAUX,
  type Demande,
  type DemandeType,
  type SejourJoueur,
} from "@/v3/lib/joueur-types";
import { StatutDemande } from "./JrBits";

const TYPES_JOUEUR: DemandeType[] = ["hebergement", "billet", "prolongation", "modification_heb", "annulation_heb", "profil"];

export function DemandesJoueur({ demandes, sejours, today, ouvrir }: { demandes: Demande[]; sejours: SejourJoueur[]; today: string; ouvrir: DemandeType | null }) {
  const router = useRouter();
  const [nouvelle, setNouvelle] = useState<DemandeType | null>(ouvrir && TYPES_JOUEUR.includes(ouvrir) ? ouvrir : null);
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [filtre, setFiltre] = useState<"en_cours" | "toutes">("en_cours");
  const liste = demandes.filter((d) => (filtre === "toutes" ? true : demandeOuverte(d.statut) || d.statut === "confirmee"));

  return (
    <div className="jr-page">
      <h1 className="jr-titre">Mes demandes</h1>
      {nouvelle ? (
        <Formulaire
          type={nouvelle}
          sejours={sejours.filter((s) => s.dateDepart >= today)}
          today={today}
          onClose={() => setNouvelle(null)}
          onDone={() => {
            setNouvelle(null);
            router.refresh();
          }}
        />
      ) : (
        <div className="jr-card">
          <h2>Nouvelle demande</h2>
          <div className="jr-grid">
            {TYPES_JOUEUR.map((t) => (
              <button key={t} type="button" className="jr-btn sec" onClick={() => setNouvelle(t)}>
                {DEMANDE_TYPE_EMOJI[t]} {DEMANDE_TYPE_LABELS[t]}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="jr-tabs">
        <button type="button" data-active={filtre === "en_cours"} onClick={() => setFiltre("en_cours")}>En cours</button>
        <button type="button" data-active={filtre === "toutes"} onClick={() => setFiltre("toutes")}>Historique</button>
      </div>

      {liste.length === 0 ? <p className="jr-sub">Aucune demande pour le moment.</p> : null}
      {liste.map((d) => (
        <article key={d.id} className="jr-card">
          <button type="button" onClick={() => setOuverte(ouverte === d.id ? null : d.id)} style={{ all: "unset", cursor: "pointer", display: "block", width: "100%" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
              <b>{DEMANDE_TYPE_EMOJI[d.type]} {DEMANDE_TYPE_LABELS[d.type]}</b>
              <StatutDemande statut={d.statut} />
            </div>
            <p className="jr-sub">
              {d.type === "billet" ? `${billetResume(d.details)} · ` : ""}
              {d.dateArrivee ? `${jrDate(d.dateArrivee)} → ${jrDate(d.dateDepart)} · ${d.nuitees ?? nuitsEntre(d.dateArrivee, d.dateDepart ?? "")} nuit(s) · ` : ""}
              envoyée le {jrDate(d.createdAt)}
            </p>
          </button>
          {DEMANDE_STATUT_AIDE[d.statut] ? <p className="jr-sub" style={{ marginTop: 6 }}>{DEMANDE_STATUT_AIDE[d.statut]}</p> : null}
          {d.commentaire ? <p className="jr-msg logistique">💬 {d.commentaire}</p> : null}
          {ouverte === d.id ? <Detail d={d} onChanged={() => router.refresh()} /> : null}
        </article>
      ))}
    </div>
  );
}

function Detail({ d, onChanged }: { d: Demande; onChanged: () => void }) {
  const [texte, setTexte] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const annulable = d.statut === "en_attente" || d.statut === "en_cours" || d.statut === "info_requise";
  return (
    <div style={{ marginTop: 10 }}>
      {d.motif ? <p className="jr-sub">Motif : {d.motif}</p> : null}
      {d.observations ? <p className="jr-sub">Observations : {d.observations}</p> : null}
      {d.messages.map((m) => (
        <div key={m.id} className={`jr-msg ${m.auteur}`}>
          <b style={{ fontSize: ".72rem" }}>{m.auteur === "logistique" ? "Logistique" : "Vous"} · {jrHeure(m.createdAt)}</b>
          <div>{m.texte}</div>
        </div>
      ))}
      {d.statut === "info_requise" ? (
        <div style={{ marginTop: 8 }}>
          <label className="jr-field">
            Votre réponse
            <textarea rows={3} value={texte} onChange={(e) => setTexte(e.target.value)} />
          </label>
          <button
            type="button"
            className="jr-btn"
            disabled={pending || !texte.trim()}
            onClick={() =>
              start(async () => {
                const r = await repondreDemandeAction(d.id, texte);
                if (r.ok) {
                  setTexte("");
                  onChanged();
                } else setErreur(r.error);
              })
            }
          >
            Envoyer ma réponse
          </button>
        </div>
      ) : null}
      <p className="jr-sub" style={{ marginTop: 8 }}>Historique</p>
      {d.historique.map((h) => (
        <p key={h.id} className="jr-sub">• {jrHeure(h.at)} — {h.nouveau ?? h.detail ?? ""}</p>
      ))}
      {annulable ? (
        <button
          type="button"
          className="jr-btn danger"
          style={{ marginTop: 10 }}
          disabled={pending}
          onClick={() => {
            if (!window.confirm("Annuler cette demande ?")) return;
            start(async () => {
              const r = await annulerDemandeAction(d.id);
              if (r.ok) onChanged();
              else setErreur(r.error);
            });
          }}
        >
          Annuler la demande
        </button>
      ) : null}
      {erreur ? <p className="jr-err">{erreur}</p> : null}
    </div>
  );
}

function Formulaire({ type, sejours, today, onClose, onDone }: { type: DemandeType; sejours: SejourJoueur[]; today: string; onClose: () => void; onDone: () => void }) {
  const [arrivee, setArrivee] = useState("");
  const [depart, setDepart] = useState("");
  const [motif, setMotif] = useState("");
  const [obs, setObs] = useState("");
  const [sejourId, setSejourId] = useState("");
  const [valeur, setValeur] = useState("");
  const [bil, setBil] = useState({ mode: "avion", villeDepart: "", destination: "", dateAller: "", dateRetour: "", evenement: "", bagages: "" });
  const [erreur, setErreur] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const heb = type !== "profil" && type !== "billet";
  const surSejour = type === "prolongation" || type === "modification_heb" || type === "annulation_heb";
  const horsDelai = type === "hebergement" && hebHorsDelai(arrivee, today);
  const motifsHeb = horsDelai ? MOTIFS_HEB_EXCEPTION : [...MOTIFS_HEB_NORMAUX, ...MOTIFS_HEB_EXCEPTION];
  const choisi = sejours.find((s) => s.sejourId === sejourId);
  const dA = surSejour && choisi ? choisi.dateArrivee : arrivee;
  const dD = surSejour && type === "annulation_heb" && choisi ? choisi.dateDepart : depart;

  return (
    <form
      className="jr-card"
      onSubmit={(e) => {
        e.preventDefault();
        setErreur(null);
        start(async () => {
          let r: { ok: boolean; error: string | null };
          try {
            r = await creerDemandeAction({
            type,
            dateArrivee: heb ? dA : "",
            dateDepart: heb ? dD : "",
            motif,
            observations: obs,
            sejourId: surSejour ? sejourId : null,
            details: type === "profil" ? { valeur } : type === "billet" ? { ...bil } : undefined,
            });
          } catch {
            r = { ok: false, error: "Connexion perdue : votre demande n'a pas été envoyée. Réessayez dans un instant." };
          }
          if (r.ok) onDone();
          else setErreur(r.error);
        });
      }}
    >
      <h2>{DEMANDE_TYPE_EMOJI[type]} {DEMANDE_TYPE_LABELS[type]}</h2>
      {type === "billet" ? (
        <>
          <label className="jr-field">
            Type de billet
            <select value={bil.mode} onChange={(e) => setBil({ ...bil, mode: e.target.value })}>
              {Object.entries(BILLET_MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <div className="jr-grid">
            <label className="jr-field">Ville de départ<input value={bil.villeDepart} onChange={(e) => setBil({ ...bil, villeDepart: e.target.value })} required /></label>
            <label className="jr-field">Destination<input value={bil.destination} onChange={(e) => setBil({ ...bil, destination: e.target.value })} required /></label>
            <label className="jr-field">Date d'aller<input type="date" min={today} value={bil.dateAller} onChange={(e) => setBil({ ...bil, dateAller: e.target.value })} required /></label>
            <label className="jr-field">Date de retour<input type="date" min={bil.dateAller || today} value={bil.dateRetour} onChange={(e) => setBil({ ...bil, dateRetour: e.target.value })} /></label>
          </div>
          <label className="jr-field">Tournoi ou stage concerné<input value={bil.evenement} onChange={(e) => setBil({ ...bil, evenement: e.target.value })} /></label>
          <label className="jr-field">Bagages<input value={bil.bagages} onChange={(e) => setBil({ ...bil, bagages: e.target.value })} placeholder="Ex. 1 valise + 1 sac de raquettes" /></label>
          <p className="jr-sub">Votre demande de billet est soumise à l'accord de la Direction Technique Nationale (DTN) et traitée par la logistique : aucun billet n'est acheté automatiquement.</p>
        </>
      ) : null}
      {surSejour ? (
        <label className="jr-field">
          Séjour concerné
          <select value={sejourId} onChange={(e) => setSejourId(e.target.value)} required>
            <option value="">— Choisir —</option>
            {sejours.map((s) => (
              <option key={s.sejourId} value={s.sejourId}>{jrDate(s.dateArrivee)} → {jrDate(s.dateDepart)}</option>
            ))}
          </select>
        </label>
      ) : null}
      {heb && type !== "annulation_heb" ? (
        <div className="jr-grid">
          <label className="jr-field">
            {type === "prolongation" ? "Nouvelle arrivée (inchangée)" : "Arrivée"}
            <input type="date" min={type === "hebergement" ? today : undefined} value={surSejour && choisi ? choisi.dateArrivee : arrivee} onChange={(e) => { setArrivee(e.target.value); if (type === "hebergement" && hebHorsDelai(e.target.value, today) && !MOTIFS_HEB_EXCEPTION.includes(motif)) setMotif(""); }} required disabled={type === "prolongation"} />
          </label>
          <label className="jr-field">
            {type === "prolongation" ? "Nouveau départ" : "Départ"}
            <input type="date" min={arrivee || today} value={depart} onChange={(e) => setDepart(e.target.value)} required />
          </label>
        </div>
      ) : null}
      {type === "hebergement" && !horsDelai ? <p className="jr-sub">🛏️ Une demande de chambre doit être faite au moins 48 h avant l'arrivée.</p> : null}
      {horsDelai ? <p className="jr-err">⏱️ Délai de 48 h non respecté. Cette demande n'est possible que pour un motif exceptionnel (tournoi, retour de compétition, convocation, urgence médicale) : elle sera signalée comme urgente à la logistique.</p> : null}
      {heb && dA && dD && nuitsEntre(dA, dD) > 0 ? <p className="jr-sub">🌙 {nuitsEntre(dA, dD)} nuit(s)</p> : null}
      {type === "profil" ? (
        <label className="jr-field">
          Donnée à modifier et nouvelle valeur
          <input value={valeur} onChange={(e) => setValeur(e.target.value)} placeholder="Ex. passeport : nouveau numéro" required />
        </label>
      ) : (
        <label className="jr-field">
          Motif {type === "hebergement" || type === "billet" ? "" : "(facultatif)"}
          <select value={motif} onChange={(e) => setMotif(e.target.value)} required={type === "hebergement" || type === "billet"}>
            <option value="">—</option>
            {(type === "hebergement" ? motifsHeb : ["Entraînement", "Stage", "Compétition", "Retour de déplacement", "Personnel", "Autre"]).map((m) => <option key={m}>{m}</option>)}
          </select>
        </label>
      )}
      <label className="jr-field">
        Observations
        <textarea rows={3} value={obs} onChange={(e) => setObs(e.target.value)} />
      </label>
      {type === "profil" ? <p className="jr-sub">Les données officielles (identité, passeport, licence) sont modifiées par la logistique après vérification.</p> : null}
      {erreur ? <p className="jr-err">{erreur}</p> : null}
      <div className="jr-grid">
        <button type="button" className="jr-btn sec" onClick={onClose}>Fermer</button>
        <button type="submit" className="jr-btn" disabled={pending}>{pending ? "Envoi…" : "Envoyer la demande"}</button>
      </div>
    </form>
  );
}
