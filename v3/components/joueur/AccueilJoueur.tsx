import Link from "next/link";
import { v3CreneauAffiche } from "@/v3/lib/format";
import type { JrAccueil } from "@/v3/lib/joueur.server";
import { JR_BASE, accesActif, jrDate, jrDateCourte } from "@/v3/lib/joueur-types";
import { CarteAcces } from "./HebergementJoueur";
import { StatutDemande } from "./JrBits";

function salut(): string {
  const h = Number(new Date().toLocaleString("fr-FR", { hour: "2-digit", hour12: false, timeZone: "Africa/Casablanca" }));
  return h < 5 || h >= 18 ? "Bonsoir" : "Bonjour";
}

/** Accueil adaptatif : seuls les blocs qui ont une vraie donnée sont affichés. */
export function AccueilJoueur({ data, today }: { data: JrAccueil; today: string }) {
  const p = data.profil;
  const initiales = p ? `${p.prenom[0] ?? ""}${p.nom[0] ?? ""}`.toUpperCase() : "";
  const prochaine = data.prochaineSeance;
  const accesVisible = data.accesActuel && accesActif(data.accesActuel, today) ? data.accesActuel : null;
  const sejourEnCours = data.sejourActuel && data.sejourActuel.dateArrivee <= today;
  const aucunSejour = !data.sejourActuel && !data.reservationEnCours;

  return (
    <div className="jr-page">
      <div className="jr-hero">
        {p?.photoUrl ? <img src={p.photoUrl} alt="" width={60} height={60} loading="eager" decoding="async" /> : <div className="jr-avatar">{initiales}</div>}
        <div style={{ minWidth: 0 }}>
          <h1>{p ? `${salut()} ${p.prenom}` : salut()}</h1>
          <p>{[p?.categorie, "Centre National FRMT"].filter(Boolean).join(" · ")}</p>
        </div>
      </div>

      {data.demandesAction > 0 ? (
        <Link href={`${JR_BASE}/demandes`} className="jr-alerte">
          <span>📨 {data.demandesAction === 1 ? "Une demande attend votre réponse" : `${data.demandesAction} demandes attendent votre réponse`}</span>
          <b>Répondre ›</b>
        </Link>
      ) : null}

      {/* Séances */}
      <section className="jr-card">
        <h2>
          Aujourd'hui <Link href={`${JR_BASE}/programme`}>Programme ›</Link>
        </h2>
        {data.seancesJour.length === 0 ? (
          <p className="jr-sub">
            Pas de séance aujourd'hui.
            {prochaine ? ` Prochaine : ${jrDateCourte(prochaine.dateSeance)}, ${v3CreneauAffiche(prochaine.heureDebut, prochaine.dureeMinutes)} — ${prochaine.axeNom}.` : ""}
          </p>
        ) : (
          data.seancesJour.map((s) => (
            <div key={s.id} className="jr-row">
              <span style={{ fontSize: 22, lineHeight: 1 }}>{s.axeEmoji}</span>
              <div style={{ minWidth: 0 }}>
                <b>{v3CreneauAffiche(s.heureDebut, s.dureeMinutes)} · {s.axeNom}{s.axe2Nom ? ` + ${s.axe2Nom}` : ""}</b>
                <p className="jr-sub">{[s.terrainNom || s.lieu, s.coachNom].filter(Boolean).join(" · ")}{s.modifiee ? " · modifié" : ""}</p>
                {s.note ? <p className="jr-sub">{s.note}</p> : null}
              </div>
            </div>
          ))
        )}
      </section>

      {/* Accès chambre : priorité absolue dès qu'il existe */}
      {accesVisible ? <CarteAcces a={accesVisible} /> : null}

      {data.sejourActuel && !accesVisible ? (
        <section className="jr-card">
          <h2>Hébergement <Link href={`${JR_BASE}/hebergement`}>Détails ›</Link></h2>
          <b>{sejourEnCours ? "Séjour en cours" : "Prochain séjour confirmé"}</b>
          <p className="jr-sub">{jrDate(data.sejourActuel.dateArrivee)} → {jrDate(data.sejourActuel.dateDepart)} · {data.sejourActuel.nuitees} nuit(s)</p>
          <p className="jr-sub">Chambre et code : vous les recevrez ici dès que la logistique les aura confirmés.</p>
        </section>
      ) : null}

      {!data.sejourActuel && data.reservationEnCours ? (
        <section className="jr-card">
          <h2>Demande de chambre <Link href={`${JR_BASE}/demandes`}>Suivre ›</Link></h2>
          <StatutDemande statut={data.reservationEnCours.statut} />
          <p className="jr-sub" style={{ marginTop: 8 }}>Du {jrDate(data.reservationEnCours.dateArrivee)} au {jrDate(data.reservationEnCours.dateDepart)}</p>
        </section>
      ) : null}

      {data.deplacement ? (
        <section className="jr-card">
          <h2>Prochain déplacement</h2>
          <b>{data.deplacement.tournoi}</b>
          <p className="jr-sub">{[data.deplacement.ville, data.deplacement.pays].filter(Boolean).join(", ")} · départ le {jrDate(data.deplacement.depart)}</p>
        </section>
      ) : null}

      <div className="jr-grid">
        <Link href={`${JR_BASE}/notifications`} className="jr-kpi" data-alert={data.nonLues > 0}>
          <b>{data.nonLues}</b>
          <span>{data.nonLues > 1 ? "notifications non lues" : "notification non lue"}</span>
        </Link>
        <Link href={`${JR_BASE}/demandes`} className="jr-kpi">
          <b>{data.nbDemandesEnCours}</b>
          <span>{data.nbDemandesEnCours > 1 ? "demandes en cours" : "demande en cours"}</span>
        </Link>
      </div>

      <div className="jr-grid">
        <Link href={`${JR_BASE}/demandes?nouvelle=hebergement`} className="jr-btn">🛏️ {aucunSejour ? "Demander une chambre" : "Chambre"}</Link>
        <Link href={`${JR_BASE}/demandes?nouvelle=billet`} className="jr-btn">✈️ Demander un billet</Link>
      </div>
    </div>
  );
}
