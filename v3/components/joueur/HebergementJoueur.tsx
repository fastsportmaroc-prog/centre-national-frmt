"use client";

import Link from "next/link";
import { useState } from "react";
import { JR_BASE, accesActif, jrDate, type AccesHebergement, type Demande, type SejourJoueur } from "@/v3/lib/joueur-types";
import { Pas, StatutDemande } from "./JrBits";

export function HebergementJoueur({ acces, sejours, demandes, today }: { acces: AccesHebergement[]; sejours: SejourJoueur[]; demandes: Demande[]; today: string }) {
  const actifs = acces.filter((a) => accesActif(a, today));
  const enAttente = demandes.filter((d) => d.type === "hebergement" && ["en_attente", "en_cours", "info_requise", "validee"].includes(d.statut));
  return (
    <div className="jr-page">
      <h1 className="jr-titre">Mon hébergement</h1>
      {actifs.map((a) => <CarteAcces key={a.id} a={a} />)}
      {sejours.filter((s) => s.dateDepart >= today && !actifs.some((a) => a.sejourId === s.sejourId)).map((s) => (
        <div key={s.sejourId} className="jr-card">
          <b>Séjour confirmé</b>
          <p className="jr-sub">{jrDate(s.dateArrivee)} → {jrDate(s.dateDepart)} · {s.nuitees} nuit(s)</p>
          <p className="jr-sub">Chambre et code : la logistique vous les enverra automatiquement.</p>
        </div>
      ))}
      {enAttente.map((d) => (
        <div key={d.id} className="jr-card">
          <div style={{ display: "flex", justifyContent: "space-between" }}><b>Demande de chambre</b><StatutDemande statut={d.statut} /></div>
          <p className="jr-sub">{jrDate(d.dateArrivee)} → {jrDate(d.dateDepart)}</p>
        </div>
      ))}
      {!actifs.length && !enAttente.length && !sejours.some((s) => s.dateDepart >= today) ? (
        <Pas titre="Aucun séjour à venir" texte="Faites une demande de chambre, la logistique vous répondra ici." lien={`${JR_BASE}/demandes?nouvelle=hebergement`} action="Demander une chambre" />
      ) : null}
    </div>
  );
}

export function CarteAcces({ a }: { a: AccesHebergement }) {
  const [copie, setCopie] = useState(false);
  const [visible, setVisible] = useState(false);
  return (
    <section className="jr-acces">
      <b>🔑 Votre accès</b>
      <dl>
        <dt>Établissement</dt><dd>{a.etablissement ?? "—"}</dd>
        <dt>Chambre</dt><dd>{a.chambre ?? "à venir"}</dd>
        <dt>Dates</dt><dd>{jrDate(a.dateArrivee)} → {jrDate(a.dateDepart)}</dd>
        <dt>Nuits</dt><dd>{a.nuitees}</dd>
      </dl>
      {a.code ? (
        <div>
          <span className="jr-code">{visible ? a.code : "••••••"}</span>
          <div className="jr-grid" style={{ marginTop: 8 }}>
            <button type="button" className="jr-btn sec" onClick={() => setVisible((v) => !v)}>{visible ? "Masquer" : "Afficher le code"}</button>
            <button
              type="button"
              className="jr-btn sec"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(a.code ?? "");
                  setCopie(true);
                  setTimeout(() => setCopie(false), 2000);
                } catch {
                  setVisible(true);
                }
              }}
            >
              {copie ? "✓ Copié" : "Copier le code"}
            </button>
          </div>
        </div>
      ) : (
        <p style={{ opacity: 0.8 }}>Code d'accès : en attente de la logistique.</p>
      )}
      {a.consignes ? <p style={{ marginTop: 10, fontSize: ".85rem" }}>{a.consignes}</p> : null}
      <p style={{ opacity: 0.6, fontSize: ".72rem", marginTop: 10 }}>Code confidentiel — ne le partagez pas. Il n'est plus affiché après la fin du séjour.</p>
    </section>
  );
}
