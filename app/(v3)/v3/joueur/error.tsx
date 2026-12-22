"use client";

import "@/v3/joueur.css";

/** Erreur réseau ou serveur : message clair et nouvel essai, sans perdre la navigation. */
export default function JoueurError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="jr-page">
      <div className="jr-card" style={{ textAlign: "center" }}>
        <p style={{ fontWeight: 800, margin: "0 0 6px" }}>Connexion difficile</p>
        <p className="jr-sub">Impossible de charger cette page. Vérifiez votre connexion puis réessayez. Vos données sont conservées.</p>
        <button type="button" className="jr-btn" style={{ marginTop: 12 }} onClick={() => reset()}>Réessayer</button>
      </div>
    </div>
  );
}
