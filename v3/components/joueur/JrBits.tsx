"use client";

import "@/v3/joueur.css";
import Link from "next/link";
import { DEMANDE_STATUT_COULEURS, DEMANDE_STATUT_LABELS, type DemandeStatut } from "@/v3/lib/joueur-types";

export function StatutDemande({ statut }: { statut: DemandeStatut }) {
  const c = DEMANDE_STATUT_COULEURS[statut];
  return (
    <span className="jr-chip" style={{ background: c.bg, color: c.fg }}>
      {DEMANDE_STATUT_LABELS[statut]}
    </span>
  );
}

export function Pas({ titre, texte, lien, action }: { titre: string; texte: string; lien?: string; action?: string }) {
  return (
    <div className="jr-card" style={{ textAlign: "center" }}>
      <p style={{ fontWeight: 700, margin: "0 0 4px" }}>{titre}</p>
      <p className="jr-sub">{texte}</p>
      {lien ? (
        <Link href={lien} className="jr-btn" style={{ marginTop: 10 }}>
          {action ?? "Ouvrir"}
        </Link>
      ) : null}
    </div>
  );
}

export function SansFiche() {
  return (
    <div className="jr-page">
      <div className="jr-card">
        <h2>Compte non relié à une fiche joueur</h2>
        <p className="jr-sub">Votre compte n'est pas encore associé à une fiche joueur du Centre. Contactez la logistique pour qu'elle renseigne votre adresse e-mail sur votre fiche.</p>
      </div>
    </div>
  );
}
