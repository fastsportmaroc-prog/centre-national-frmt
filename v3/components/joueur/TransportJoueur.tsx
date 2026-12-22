import Link from "next/link";
import type { DeplacementJoueur } from "@/v3/lib/joueur.server";
import { JR_BASE, billetResume, jrDate, type Demande } from "@/v3/lib/joueur-types";
import { Pas, StatutDemande } from "./JrBits";

export function TransportJoueur({ billets, deplacements, today }: { billets: Demande[]; deplacements: DeplacementJoueur[]; today: string }) {
  const aVenir = deplacements.filter((d) => d.retour >= today);
  return (
    <div className="jr-page">
      <h1 className="jr-titre">Mes déplacements</h1>
      {aVenir.map((d) => (
        <section key={d.id} className="jr-card">
          <h2>Compétition</h2>
          <b>{d.tournoi}</b>
          <p className="jr-sub">{[d.ville, d.pays].filter(Boolean).join(", ")}</p>
          <p className="jr-sub">Départ {jrDate(d.depart)} · retour prévu {jrDate(d.retour)}</p>
        </section>
      ))}
      <section className="jr-card">
        <h2>Demandes de billet</h2>
        {billets.length === 0 ? <p className="jr-sub">Aucune demande de billet.</p> : null}
        {billets.map((b) => (
          <div key={b.id} className="jr-row">
            <div style={{ minWidth: 0, flex: 1 }}>
              <b>{billetResume(b.details)}</b>
              {b.motif ? <p className="jr-sub">{b.motif}</p> : null}
            </div>
            <StatutDemande statut={b.statut} />
          </div>
        ))}
      </section>
      {aVenir.length === 0 && billets.length === 0 ? <Pas titre="Aucun déplacement" texte="Besoin d'un billet pour un tournoi ou un stage ?" lien={`${JR_BASE}/demandes?nouvelle=billet`} action="Demander un billet" /> : (
        <Link href={`${JR_BASE}/demandes?nouvelle=billet`} className="jr-btn">✈️ Demander un billet</Link>
      )}
    </div>
  );
}
