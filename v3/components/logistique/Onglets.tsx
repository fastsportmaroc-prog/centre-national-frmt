"use client";

import { useMemo, useState } from "react";
import {
  LOG_STATUT_LABELS,
  logAjouterJours,
  logDate,
  logDateCourte,
  logDH,
  logJourSemaine,
  logLignesActives,
  logMontantLigne,
  logNuits,
  logStatutAffiche,
  type LogLettre,
  type LogLigne,
  type LogStatutAffiche,
} from "@/v3/lib/logistique-types";
import type { LogCtx } from "./LogistiqueView";
import { Avatar, carte, Kpi, MUTED, Section, StatutChip, VERT } from "./ui";

type LigneL = LogLigne & { lettre: LogLettre };

/** Nuitées d'une ligne comprises dans [debut, fin[ (période). */
function nuitsDans(l: LigneL, debut: string, fin: string): number {
  const a = l.dateArrivee > debut ? l.dateArrivee : debut;
  const b = l.dateDepart < fin ? l.dateDepart : fin;
  return logNuits(a, b);
}

function montantDans(l: LigneL, debut: string, fin: string): number {
  const total = logNuits(l.dateArrivee, l.dateDepart);
  if (!total) return 0;
  return (logMontantLigne(l) * nuitsDans(l, debut, fin)) / total;
}

function moisBornes(today: string, decalage = 0): { debut: string; fin: string; label: string } {
  const [y, m] = today.split("-").map(Number);
  const d = new Date(Date.UTC(y!, m! - 1 + decalage, 1));
  const f = new Date(Date.UTC(y!, m! + decalage, 1));
  const label = d.toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
  return { debut: d.toISOString().slice(0, 10), fin: f.toISOString().slice(0, 10), label: label.charAt(0).toUpperCase() + label.slice(1) };
}

function PersonneLigne({ l, droite, onClick }: { l: LigneL; droite?: React.ReactNode; onClick?: () => void }) {
  return (
    <button type="button" className="lg-row lg-row-btn" onClick={onClick}>
      <Avatar nom={l.nom} photoUrl={l.photoUrl} type={l.beneficiaireType} />
      <div className="lg-row-main">
        <strong>{l.nom}</strong>
        <span>
          {l.qualite ?? (l.beneficiaireType === "joueur" ? "Joueur" : "Staff")} · {logDateCourte(l.dateArrivee)} → {logDateCourte(l.dateDepart)} · {l.lettre.reference}
        </span>
      </div>
      {droite ? <div className="lg-row-side">{droite}</div> : null}
    </button>
  );
}

// ================================================================== Tableau de bord

export function TableauDeBord({ load, ouvrirLettre, allerA, nouvelleLettre }: LogCtx) {
  const t = load.today;
  const lignes = useMemo(() => logLignesActives(load.lettres), [load.lettres]);
  const presents = lignes.filter((l) => l.dateArrivee <= t && l.dateDepart > t);
  const dans7 = logAjouterJours(t, 7);
  const arrivees = lignes.filter((l) => l.dateArrivee >= t && l.dateArrivee <= dans7).sort((a, b) => a.dateArrivee.localeCompare(b.dateArrivee));
  const departs = lignes.filter((l) => l.dateDepart >= t && l.dateDepart <= dans7).sort((a, b) => a.dateDepart.localeCompare(b.dateDepart));
  const mois = moisBornes(t);
  const nuitsMois = lignes.reduce((s, l) => s + nuitsDans(l, mois.debut, mois.fin), 0);
  const depenseMois = lignes.reduce((s, l) => s + montantDans(l, mois.debut, mois.fin), 0);
  const brouillons = load.lettres.filter((l) => l.statut === "brouillon");
  const aEnvoyer = load.lettres.filter((l) => l.statut === "validee");
  const billets = load.billets.filter((b) => b.statut === "a_valider");
  const vols = load.billets.filter((b) => b.statut === "valide" && b.dateVol && b.dateVol >= t && b.dateVol <= dans7);
  const finProches = presents.filter((l) => l.dateDepart <= logAjouterJours(t, 2));

  return (
    <div className="lg-stack">
      <div className="lg-kpis">
        <Kpi label="Hébergés aujourd'hui" valeur={presents.length} detail={`${presents.filter((p) => p.beneficiaireType === "joueur").length} joueurs · ${presents.filter((p) => p.beneficiaireType === "staff").length} staff`} ton="vert" onClick={() => allerA("hebergements")} />
        <Kpi label="Arrivées · 7 jours" valeur={arrivees.length} ton="bleu" onClick={() => allerA("mouvements")} />
        <Kpi label="Départs · 7 jours" valeur={departs.length} ton="or" onClick={() => allerA("mouvements")} />
        <Kpi label="Lettres à traiter" valeur={brouillons.length + aEnvoyer.length} detail={`${brouillons.length} brouillon · ${aEnvoyer.length} à envoyer`} ton={brouillons.length + aEnvoyer.length ? "rouge" : undefined} onClick={() => allerA("lettres")} />
        <Kpi label={`Nuitées · ${mois.label}`} valeur={nuitsMois} />
        <Kpi label={`Prévisionnel · ${mois.label}`} valeur={logDH(depenseMois)} detail="Interne" />
      </div>

      {brouillons.length + aEnvoyer.length + billets.length + finProches.length > 0 ? (
        <Section titre="À faire">
          <div className="lg-liste">
            {brouillons.map((l) => (
              <button key={l.id} type="button" className="lg-todo" onClick={() => ouvrirLettre(l.id)}>
                <span>✍️</span> Finaliser et valider le brouillon <b>{l.reference}</b> ({l.lignes.length} pers.)
              </button>
            ))}
            {aEnvoyer.map((l) => (
              <button key={l.id} type="button" className="lg-todo" onClick={() => ouvrirLettre(l.id)}>
                <span>📤</span> Envoyer la lettre validée <b>{l.reference}</b> à l'établissement
              </button>
            ))}
            {billets.length ? (
              <button type="button" className="lg-todo" onClick={() => allerA("billets")}>
                <span>✈️</span> {billets.length} billet{billets.length > 1 ? "s" : ""} à vérifier et valider
              </button>
            ) : null}
            {finProches.map((l) => (
              <button key={l.id} type="button" className="lg-todo" onClick={() => ouvrirLettre(l.lettre.id)}>
                <span>⏳</span> Fin de séjour {logDateCourte(l.dateDepart)} : <b>{l.nom}</b> — prolonger ?
              </button>
            ))}
          </div>
        </Section>
      ) : null}

      <div className="lg-colonnes">
        <Section titre={`Hébergés aujourd'hui (${presents.length})`} vide="Personne n'est hébergé aujourd'hui.">
          {presents.length ? (
            <div className="lg-liste">
              {presents
                .sort((a, b) => a.dateDepart.localeCompare(b.dateDepart))
                .map((l) => (
                  <PersonneLigne key={l.id} l={l} onClick={() => ouvrirLettre(l.lettre.id)} droite={<span className="lg-muted">départ {logDateCourte(l.dateDepart)}</span>} />
                ))}
            </div>
          ) : null}
        </Section>
        <Section titre="Prochains mouvements (7 jours)" vide="Aucune arrivée ni départ prévu cette semaine.">
          {arrivees.length + departs.length + vols.length ? (
            <div className="lg-liste">
              {arrivees.map((l) => (
                <PersonneLigne key={`a${l.id}`} l={l} onClick={() => ouvrirLettre(l.lettre.id)} droite={<span className="lg-fleche is-in">↘ {logJourSemaine(l.dateArrivee)} {logDateCourte(l.dateArrivee)}</span>} />
              ))}
              {departs.map((l) => (
                <PersonneLigne key={`d${l.id}`} l={l} onClick={() => ouvrirLettre(l.lettre.id)} droite={<span className="lg-fleche is-out">↗ {logJourSemaine(l.dateDepart)} {logDateCourte(l.dateDepart)}</span>} />
              ))}
              {vols.map((b) => (
                <div key={b.id} className="lg-row">
                  <span className="lg-avatar lg-avatar-txt is-staff" style={{ width: 34, height: 34 }}>✈️</span>
                  <div className="lg-row-main">
                    <strong>{b.nom}</strong>
                    <span>
                      {b.numeroVol ?? "Vol"} · {b.origine ?? "?"} → {b.destination ?? "?"} {b.heureDepart ? `· ${b.heureDepart}` : ""}
                    </span>
                  </div>
                  <span className="lg-muted">{logDateCourte(b.dateVol)}</span>
                </div>
              ))}
            </div>
          ) : null}
        </Section>
      </div>
      {!load.lettres.some((l) => !l.importee) ? (
        <div style={carte} className="lg-astuce">
          <b>Premier pas :</b> préparez votre prochaine lettre ici. Une fois validée, elle alimente automatiquement l'onglet Hébergement et l'Effectif — vous ne saisissez qu'une seule fois.
          <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={nouvelleLettre}>
            Préparer une lettre
          </button>
        </div>
      ) : null}
    </div>
  );
}

// ================================================================== Lettres

export function LettresOnglet({ load, ouvrirLettre, nouvelleLettre }: LogCtx) {
  const [filtre, setFiltre] = useState<"actives" | LogStatutAffiche | "toutes">("actives");
  const [q, setQ] = useState("");
  const avecStatut = load.lettres.map((l) => ({ l, s: logStatutAffiche(l, load.today) }));
  const compte = (s: LogStatutAffiche) => avecStatut.filter((x) => x.s === s).length;
  const liste = avecStatut
    .filter(({ s }) =>
      filtre === "toutes" ? true : filtre === "actives" ? s !== "termine" && s !== "annulee" : s === filtre
    )
    .filter(({ l }) => !q || `${l.reference} ${l.lignes.map((x) => x.nom).join(" ")}`.toLowerCase().includes(q.toLowerCase()));
  const filtres: { id: typeof filtre; label: string }[] = [
    { id: "actives", label: "En cours" },
    ...(["brouillon", "validee", "envoyee", "confirmee", "en_cours", "termine", "annulee"] as LogStatutAffiche[]).map((s) => ({ id: s, label: `${LOG_STATUT_LABELS[s]} (${compte(s)})` })),
    { id: "toutes", label: "Toutes" },
  ];
  return (
    <div className="lg-stack">
      <div className="lg-barre">
        <input className="v3-input" placeholder="Rechercher une référence, une personne…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={nouvelleLettre}>
          ＋ Nouvelle lettre
        </button>
      </div>
      <div className="lg-filtres">
        {filtres.map((f) => (
          <button key={f.id} type="button" data-active={filtre === f.id ? "true" : "false"} onClick={() => setFiltre(f.id)}>
            {f.label}
          </button>
        ))}
      </div>
      {liste.length === 0 ? <p className="lg-vide">Aucune lettre dans cette sélection.</p> : null}
      <div className="lg-cartes">
        {liste.map(({ l, s }) => {
          const actives = l.lignes.filter((x) => x.statut === "active");
          const nuits = actives.reduce((t, x) => t + logNuits(x.dateArrivee, x.dateDepart), 0);
          const debut = actives.length ? actives.reduce((m, x) => (x.dateArrivee < m ? x.dateArrivee : m), actives[0]!.dateArrivee) : null;
          const fin = actives.length ? actives.reduce((m, x) => (x.dateDepart > m ? x.dateDepart : m), actives[0]!.dateDepart) : null;
          return (
            <button key={l.id} type="button" className="lg-lettre" onClick={() => ouvrirLettre(l.id)}>
              <div className="lg-lettre-top">
                <strong>{l.reference}</strong>
                <StatutChip statut={s} />
              </div>
              <span className="lg-lettre-dates">
                {debut ? `${logDateCourte(debut)} → ${logDate(fin)}` : "Sans dates"} · lettre du {logDateCourte(l.dateLettre)}
              </span>
              <div className="lg-avatars">
                {actives.slice(0, 6).map((x) => (
                  <Avatar key={x.id} nom={x.nom} photoUrl={x.photoUrl} type={x.beneficiaireType} size={28} />
                ))}
                {actives.length > 6 ? <span className="lg-muted">+{actives.length - 6}</span> : null}
              </div>
              <span className="lg-lettre-noms">{actives.map((x) => x.nom).join(", ") || "Aucune personne"}</span>
              <div className="lg-lettre-pied">
                <span>
                  {actives.length} pers. · {nuits} nuitées
                </span>
                <b>{logDH(actives.reduce((t, x) => t + logMontantLigne(x), 0))}</b>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ================================================================== Gestion des hébergements

export function HebergementsOnglet({ load, ouvrirLettre }: LogCtx) {
  const t = load.today;
  const lignes = useMemo(() => logLignesActives(load.lettres), [load.lettres]);
  const [decalage, setDecalage] = useState(0);
  const mois = moisBornes(t, decalage);
  const presents = lignes.filter((l) => l.dateArrivee <= t && l.dateDepart > t);
  const dans14 = logAjouterJours(t, 14);
  const arrivees = lignes.filter((l) => l.dateArrivee > t && l.dateArrivee <= dans14).sort((a, b) => a.dateArrivee.localeCompare(b.dateArrivee));
  const departs = lignes.filter((l) => l.dateDepart > t && l.dateDepart <= dans14).sort((a, b) => a.dateDepart.localeCompare(b.dateDepart));
  const futures = lignes.filter((l) => l.dateArrivee > dans14).sort((a, b) => a.dateArrivee.localeCompare(b.dateArrivee));
  const prolongations = load.journal.filter((j) => j.action === "prolongation").slice(0, 12);

  const duMois = lignes.filter((l) => nuitsDans(l, mois.debut, mois.fin) > 0);
  const parPersonne = new Map<string, { nom: string; type: string; photo: string | null; nuits: number; montant: number }>();
  for (const l of duMois) {
    const x = parPersonne.get(l.personneKey) ?? { nom: l.nom, type: l.beneficiaireType, photo: l.photoUrl, nuits: 0, montant: 0 };
    x.nuits += nuitsDans(l, mois.debut, mois.fin);
    x.montant += montantDans(l, mois.debut, mois.fin);
    parPersonne.set(l.personneKey, x);
  }
  const parEtab = new Map<string, { nom: string; nuits: number; montant: number }>();
  for (const l of duMois) {
    const e = load.etablissements.find((x) => x.id === l.lettre.etablissementId);
    const k = e?.id ?? "—";
    const x = parEtab.get(k) ?? { nom: e?.nom ?? "Non précisé", nuits: 0, montant: 0 };
    x.nuits += nuitsDans(l, mois.debut, mois.fin);
    x.montant += montantDans(l, mois.debut, mois.fin);
    parEtab.set(k, x);
  }
  const prevision = [0, 1, 2].map((d) => {
    const m = moisBornes(t, d);
    return { ...m, montant: lignes.reduce((s, l) => s + montantDans(l, m.debut, m.fin), 0), nuits: lignes.reduce((s, l) => s + nuitsDans(l, m.debut, m.fin), 0) };
  });
  const maxPrev = Math.max(1, ...prevision.map((p) => p.montant));

  const liste = (ls: LigneL[], date: (l: LigneL) => string) => (
    <div className="lg-liste">
      {ls.map((l) => (
        <PersonneLigne key={l.id} l={l} onClick={() => ouvrirLettre(l.lettre.id)} droite={<span className="lg-muted">{date(l)}</span>} />
      ))}
    </div>
  );

  return (
    <div className="lg-stack">
      <p className="lg-info">Source : vos lettres validées, envoyées ou confirmées. L'onglet Hébergement reçoit automatiquement ces séjours (selon les permissions existantes).</p>
      <div className="lg-colonnes">
        <Section titre={`Actuellement hébergés (${presents.length})`} vide="Personne n'est hébergé aujourd'hui.">
          {presents.length ? liste(presents, (l) => `jusqu'au ${logDateCourte(l.dateDepart)}`) : null}
        </Section>
        <Section titre={`Prochaines arrivées · 14 j (${arrivees.length})`} vide="Aucune arrivée prévue.">
          {arrivees.length ? liste(arrivees, (l) => `${logJourSemaine(l.dateArrivee)} ${logDateCourte(l.dateArrivee)}`) : null}
        </Section>
        <Section titre={`Prochains départs · 14 j (${departs.length})`} vide="Aucun départ prévu.">
          {departs.length ? liste(departs, (l) => `${logJourSemaine(l.dateDepart)} ${logDateCourte(l.dateDepart)}`) : null}
        </Section>
        <Section titre={`Réservations futures (${futures.length})`} vide="Aucune réservation au-delà de 14 jours.">
          {futures.length ? liste(futures, (l) => logDateCourte(l.dateArrivee)) : null}
        </Section>
      </div>

      <Section titre="Dépenses prévisionnelles (internes)">
        <div className="lg-barres">
          {prevision.map((p) => (
            <div key={p.debut} className="lg-barre-ligne">
              <span className="lg-barre-label">{p.label}</span>
              <div className="lg-barre-piste">
                <div className="lg-barre-val" style={{ width: `${Math.max(2, (p.montant / maxPrev) * 100)}%` }} />
              </div>
              <span className="lg-barre-chiffre">
                <b>{logDH(p.montant)}</b> · {p.nuits} nuitées
              </span>
            </div>
          ))}
        </div>
      </Section>

      <section style={carte} className="lg-section">
        <div className="lg-section-head">
          <p className="lg-section-titre">Nuitées par personne et par établissement</p>
          <div className="lg-mois-nav">
            <button type="button" className="v3-icon-btn" onClick={() => setDecalage((d) => d - 1)} aria-label="Mois précédent">
              ‹
            </button>
            <b>{mois.label}</b>
            <button type="button" className="v3-icon-btn" onClick={() => setDecalage((d) => d + 1)} aria-label="Mois suivant">
              ›
            </button>
          </div>
        </div>
        {parEtab.size ? (
          <div className="lg-etabs">
            {[...parEtab.values()].map((e) => (
              <div key={e.nom} className="lg-etab">
                <span>{e.nom}</span>
                <b>{e.nuits} nuitées</b>
                <span className="lg-muted">{logDH(e.montant)}</span>
              </div>
            ))}
          </div>
        ) : null}
        {parPersonne.size === 0 ? <p className="lg-vide">Aucune nuitée sur ce mois.</p> : null}
        <div className="lg-table-scroll">
          <table className="lg-table">
            <thead>
              <tr>
                <th>Personne</th>
                <th>Nuitées</th>
                <th>Prévisionnel</th>
              </tr>
            </thead>
            <tbody>
              {[...parPersonne.values()]
                .sort((a, b) => b.nuits - a.nuits)
                .map((p) => (
                  <tr key={p.nom}>
                    <td>
                      <span className="lg-cell-personne">
                        <Avatar nom={p.nom} photoUrl={p.photo} type={p.type as "joueur" | "staff"} size={26} /> {p.nom}
                      </span>
                    </td>
                    <td>{p.nuits}</td>
                    <td>{logDH(p.montant)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>

      <Section titre="Prolongations récentes" vide="Aucune prolongation enregistrée.">
        {prolongations.length ? (
          <div className="lg-liste">
            {prolongations.map((j) => {
              const d = (j.detail ?? {}) as { de?: string; vers?: string; ligne?: string };
              const ligne = load.lettres.flatMap((l) => l.lignes).find((x) => x.id === d.ligne);
              return (
                <button key={j.id} type="button" className="lg-todo" onClick={() => j.lettreId && ouvrirLettre(j.lettreId)}>
                  <span>⏩</span> <b>{ligne?.nom ?? "Séjour"}</b> · départ {logDateCourte(d.de)} → {logDateCourte(d.vers)} · {j.reference}
                </button>
              );
            })}
          </div>
        ) : null}
      </Section>
    </div>
  );
}

// ================================================================== Arrivées et départs

export function ArriveesOnglet({ load, ouvrirLettre }: LogCtx) {
  const t = load.today;
  const [jours, setJours] = useState(14);
  const lignes = useMemo(() => logLignesActives(load.lettres), [load.lettres]);
  const fin = logAjouterJours(t, jours);
  const dates: string[] = [];
  for (let d = t; d <= fin; d = logAjouterJours(d, 1)) dates.push(d);
  const vols = load.billets.filter((b) => b.statut !== "rejete" && b.dateVol);
  return (
    <div className="lg-stack">
      <div className="lg-filtres">
        {[7, 14, 30].map((n) => (
          <button key={n} type="button" data-active={jours === n ? "true" : "false"} onClick={() => setJours(n)}>
            {n} jours
          </button>
        ))}
      </div>
      <div className="lg-timeline">
        {dates.map((d) => {
          const arr = lignes.filter((l) => l.dateArrivee === d);
          const dep = lignes.filter((l) => l.dateDepart === d);
          const v = vols.filter((b) => b.dateVol === d);
          if (!arr.length && !dep.length && !v.length) return null;
          return (
            <div key={d} className="lg-jour">
              <div className="lg-jour-date">
                <span>{logJourSemaine(d)}</span>
                <b>{Number(d.slice(8, 10))}</b>
                <span>{logDateCourte(d).split(" ")[1]}</span>
                {d === t ? <em>Aujourd'hui</em> : null}
              </div>
              <div className="lg-jour-corps">
                {arr.map((l) => (
                  <button key={`a${l.id}`} type="button" className="lg-mvt is-in" onClick={() => ouvrirLettre(l.lettre.id)}>
                    <span className="lg-mvt-ico">↘</span>
                    <Avatar nom={l.nom} photoUrl={l.photoUrl} type={l.beneficiaireType} size={26} />
                    <span className="lg-mvt-txt">
                      <b>{l.nom}</b> arrive · {logNuits(l.dateArrivee, l.dateDepart)} nuits · {l.lettre.reference}
                    </span>
                  </button>
                ))}
                {dep.map((l) => (
                  <button key={`d${l.id}`} type="button" className="lg-mvt is-out" onClick={() => ouvrirLettre(l.lettre.id)}>
                    <span className="lg-mvt-ico">↗</span>
                    <Avatar nom={l.nom} photoUrl={l.photoUrl} type={l.beneficiaireType} size={26} />
                    <span className="lg-mvt-txt">
                      <b>{l.nom}</b> quitte l'hébergement · {l.lettre.reference}
                    </span>
                  </button>
                ))}
                {v.map((b) => (
                  <div key={b.id} className="lg-mvt is-vol">
                    <span className="lg-mvt-ico">✈</span>
                    <span className="lg-mvt-txt">
                      <b>{b.nom}</b> · {b.numeroVol ?? "vol"} {b.origine ?? ""}→{b.destination ?? ""} {b.heureDepart ? `· ${b.heureDepart}` : ""}
                      {b.heureArrivee ? `–${b.heureArrivee}` : ""} {b.statut === "a_valider" ? "· à valider" : ""}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
        {dates.every((d) => !lignes.some((l) => l.dateArrivee === d || l.dateDepart === d) && !vols.some((b) => b.dateVol === d)) ? (
          <p className="lg-vide">Aucun mouvement sur la période.</p>
        ) : null}
      </div>
      <p className="lg-info" style={{ color: MUTED }}>
        Les dates d'hébergement des lettres font foi pour la présence des joueurs, indépendamment des vols.
      </p>
    </div>
  );
}

// ================================================================== Historique et archives

export function HistoriqueOnglet({ load, ouvrirLettre }: LogCtx) {
  const annees = [...new Set(load.lettres.map((l) => l.dateLettre.slice(0, 4)))].sort().reverse();
  const [annee, setAnnee] = useState("");
  const [q, setQ] = useState("");
  const liste = load.lettres
    .filter((l) => !annee || l.dateLettre.startsWith(annee))
    .filter((l) => !q || `${l.reference} ${l.lignes.map((x) => x.nom).join(" ")}`.toLowerCase().includes(q.toLowerCase()));
  const ACTIONS: Record<string, string> = {
    creation: "Création",
    modification: "Modification",
    statut: "Changement de statut",
    synchro: "Synchronisation",
    prolongation: "Prolongation",
    raccourcissement: "Raccourcissement",
    annulation_ligne: "Annulation d'une réservation",
    reactivation_ligne: "Réactivation",
    import_historique: "Reprise de l'historique",
  };
  return (
    <div className="lg-stack">
      <div className="lg-barre">
        <input className="v3-input" placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="v3-input" style={{ maxWidth: 140 }} value={annee} onChange={(e) => setAnnee(e.target.value)}>
          <option value="">Toutes années</option>
          {annees.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      </div>
      <section style={carte}>
        <div className="lg-table-scroll">
          <table className="lg-table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Date</th>
                <th>Statut</th>
                <th>Pers.</th>
                <th>Nuitées</th>
                <th>Prévisionnel</th>
              </tr>
            </thead>
            <tbody>
              {liste.map((l) => {
                const actives = l.lignes.filter((x) => x.statut === "active");
                return (
                  <tr key={l.id} onClick={() => ouvrirLettre(l.id)} className="lg-tr-click">
                    <td>
                      <b>{l.reference}</b>
                      {l.importee ? <span className="lg-muted"> · reprise</span> : null}
                    </td>
                    <td>{logDate(l.dateLettre)}</td>
                    <td>
                      <StatutChip statut={logStatutAffiche(l, load.today)} />
                    </td>
                    <td>{actives.length}</td>
                    <td>{actives.reduce((s, x) => s + logNuits(x.dateArrivee, x.dateDepart), 0)}</td>
                    <td>{logDH(actives.reduce((s, x) => s + logMontantLigne(x), 0))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <Section titre="Journal des opérations" vide="Aucune opération.">
        {load.journal.filter((j) => j.action !== "synchro").length ? (
          <div className="lg-liste">
            {load.journal
              .filter((j) => j.action !== "synchro")
              .slice(0, 60)
              .map((j) => {
                const d = (j.detail ?? {}) as { de?: string; vers?: string };
                return (
                  <div key={j.id} className="lg-journal">
                    <span className="lg-muted">{new Date(j.createdAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Casablanca" })}</span>
                    <span>
                      <b>{ACTIONS[j.action] ?? j.action}</b> {j.reference ? `· ${j.reference}` : ""}
                      {j.action === "statut" && d.de ? ` · ${LOG_STATUT_LABELS[d.de as LogStatutAffiche] ?? d.de} → ${LOG_STATUT_LABELS[d.vers as LogStatutAffiche] ?? d.vers}` : ""}
                      {(j.action === "prolongation" || j.action === "raccourcissement") && d.de ? ` · départ ${logDateCourte(d.de)} → ${logDateCourte(d.vers)}` : ""}
                    </span>
                  </div>
                );
              })}
          </div>
        ) : null}
      </Section>
      <p className="lg-info" style={{ color: VERT }}>
        Rien n'est supprimé : une réservation annulée reste visible ici et dans le journal.
      </p>
    </div>
  );
}
