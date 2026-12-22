"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { majDeplacementAction, saveNoteInterneAction, supprimerDeplacementAction } from "@/v3/lib/competition-actions";
import {
  COMP_STATUT_COULEURS,
  COMP_STATUT_LABELS,
  compAjouterJours,
  compDate,
  compDateLongue,
  compDestination,
  compEstEnCours,
  compEstInternational,
  compPeriode,
  compRetourAConfirmer,
  compStatsAnnee,
  compStatut,
  type CompDepl,
  type CompLoad,
  type CompStatut,
} from "@/v3/lib/competition-types";
import { Avatar, Champ, Feuille, Kpi } from "../logistique/ui";
import { DeplacementForm } from "./DeplacementForm";
import { Flag } from "./Flag";

const CompetitionMap = dynamic(() => import("./CompetitionMap").then((m) => m.CompetitionMap), {
  ssr: false,
  loading: () => <p className="lg-vide">Chargement de la carte…</p>,
});

type Vue = "cours" | "avenir" | "historique" | "stats";
const VUES: { id: Vue; label: string }[] = [
  { id: "cours", label: "En cours" },
  { id: "avenir", label: "À venir" },
  { id: "historique", label: "Historique" },
  { id: "stats", label: "Statistiques" },
];

function StatutChip({ statut }: { statut: CompStatut }) {
  const c = COMP_STATUT_COULEURS[statut];
  return (
    <span className="lg-chip" style={{ background: c.bg, color: c.fg }}>
      {COMP_STATUT_LABELS[statut]}
    </span>
  );
}

function norm(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function CompetitionView({ load, embarque = false }: { load: CompLoad; embarque?: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const [vue, setVue] = useState<Vue>("cours");
  const [carte, setCarte] = useState(false);
  const [q, setQ] = useState("");
  const [portee, setPortee] = useState<"tous" | "maroc" | "international">("tous");
  const [circuit, setCircuit] = useState("");
  const [pays, setPays] = useState("");
  const [annee, setAnnee] = useState(String(new Date(`${load.today}T12:00:00Z`).getUTCFullYear()));
  const [form, setForm] = useState<{ initial: CompDepl | null } | null>(params.get("nouveau") === "1" && load.droits.ajouter ? { initial: null } : null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const h = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(h);
  }, [toast]);

  const { today, droits } = load;
  const avecStatut = useMemo(() => load.deplacements.map((d) => ({ d, statut: compStatut(d, today) })), [load.deplacements, today]);

  const kpis = useMemo(() => {
    const cours = avecStatut.filter((x) => compEstEnCours(x.statut));
    const finSemaine = compAjouterJours(today, 6);
    const tournoisEnCours = new Set(cours.filter((x) => x.d.tournoi.debut <= today && x.d.tournoi.fin >= today).map((x) => x.d.tournoiId));
    return {
      enCompetition: cours.length,
      maroc: cours.filter((x) => !compEstInternational(x.d.tournoi)).length,
      international: cours.filter((x) => compEstInternational(x.d.tournoi)).length,
      tournois: tournoisEnCours.size,
      retours: cours.filter((x) => !x.d.retourConfirme && x.d.retourPrevu <= finSemaine).length,
      departs: avecStatut.filter((x) => x.statut === "depart_programme").length,
      aConfirmer: cours.filter((x) => compRetourAConfirmer(x.d, today)).length,
    };
  }, [avecStatut, today]);

  const circuits = useMemo(() => [...new Set(load.deplacements.map((d) => d.tournoi.circuit))].sort(), [load.deplacements]);
  const paysListe = useMemo(
    () => [...new Map(load.deplacements.filter((d) => d.tournoi.paysCode).map((d) => [d.tournoi.paysCode!, d.tournoi.paysNom ?? d.tournoi.paysCode!])).entries()].sort((a, b) => a[1].localeCompare(b[1], "fr")),
    [load.deplacements],
  );
  const annees = useMemo(() => {
    const set = new Set<string>([annee]);
    for (const d of load.deplacements) set.add(d.tournoi.debut.slice(0, 4));
    return [...set].sort().reverse();
  }, [load.deplacements, annee]);

  const filtre = (x: { d: CompDepl; statut: CompStatut }) => {
    const { d } = x;
    if (portee === "maroc" && compEstInternational(d.tournoi)) return false;
    if (portee === "international" && !compEstInternational(d.tournoi)) return false;
    if (circuit && d.tournoi.circuit !== circuit) return false;
    if (pays && d.tournoi.paysCode !== pays) return false;
    if (q.trim()) {
      const hay = norm(`${d.joueurNom} ${d.tournoi.nom} ${d.tournoi.ville ?? ""} ${d.tournoi.paysNom ?? ""} ${d.coachNom ?? ""}`);
      if (!norm(q.trim()).split(/\s+/).every((m) => hay.includes(m))) return false;
    }
    return true;
  };

  const liste = useMemo(() => {
    let l = avecStatut.filter(filtre);
    if (vue === "cours") l = l.filter((x) => compEstEnCours(x.statut)).sort((a, b) => a.d.retourPrevu.localeCompare(b.d.retourPrevu) || a.d.joueurNom.localeCompare(b.d.joueurNom, "fr"));
    else if (vue === "avenir") l = l.filter((x) => x.statut === "depart_programme").sort((a, b) => a.d.depart.localeCompare(b.d.depart) || a.d.joueurNom.localeCompare(b.d.joueurNom, "fr"));
    else if (vue === "historique")
      l = l
        .filter((x) => (x.statut === "de_retour" || x.statut === "annule") && x.d.tournoi.debut.startsWith(annee))
        .sort((a, b) => b.d.depart.localeCompare(a.d.depart) || a.d.joueurNom.localeCompare(b.d.joueurNom, "fr"));
    return l;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avecStatut, vue, q, portee, circuit, pays, annee]);

  const deplMap = useMemo(() => new Map(load.deplacements.map((d) => [d.id, d])), [load.deplacements]);
  const detail = detailId ? deplMap.get(detailId) ?? null : null;
  const stats = useMemo(() => compStatsAnnee(load.deplacements.filter((d) => filtre({ d, statut: "de_retour" })), Number(annee)), [load.deplacements, annee, q, portee, circuit, pays]); // eslint-disable-line react-hooks/exhaustive-deps
  const carteDepl = useMemo(() => avecStatut.filter((x) => compEstEnCours(x.statut) || x.statut === "depart_programme").filter(filtre).map((x) => x.d), [avecStatut, q, portee, circuit, pays]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!load.ready) {
    return (
      <div className="lg-page">
        <p className="v3-h1">En compétition</p>
        <p className="lg-erreur">{load.error ?? "Chargement impossible."}</p>
      </div>
    );
  }

  const compte = (v: Vue) => (v === "cours" ? kpis.enCompetition : v === "avenir" ? kpis.departs : 0);

  return (
    <div className={embarque ? "cp-page is-embarque" : "lg-page cp-page"}>
      <header className="lg-header">
        <div style={{ minWidth: 0 }}>
          {embarque ? null : <p className="lg-titre">En compétition</p>}
          <p className="lg-sous">Joueurs du Centre National en déplacement · mis à jour automatiquement dans l&apos;Effectif</p>
        </div>
        {droits.ajouter ? (
          <button type="button" className="v3-btn v3-btn-primary lg-cta" onClick={() => setForm({ initial: null })}>
            ＋ Nouveau déplacement
          </button>
        ) : null}
      </header>

      <section className="cp-kpis" aria-label="Indicateurs">
        <Kpi label="En compétition" valeur={kpis.enCompetition} detail="joueurs absents du CNE" ton="vert" onClick={() => setVue("cours")} />
        <Kpi label="Au Maroc" valeur={kpis.maroc} ton="vert" />
        <Kpi label="À l'international" valeur={kpis.international} ton="bleu" />
        <Kpi label="Tournois en cours" valeur={kpis.tournois} />
        <Kpi label="Retours cette semaine" valeur={kpis.retours} ton={kpis.aConfirmer ? "rouge" : "or"} detail={kpis.aConfirmer ? `${kpis.aConfirmer} à confirmer` : undefined} />
        <Kpi label="Départs programmés" valeur={kpis.departs} ton="or" onClick={() => setVue("avenir")} />
      </section>

      {kpis.aConfirmer && droits.modifier ? (
        <p className="cp-alerte-ligne">
          ⚠️ {kpis.aConfirmer} retour{kpis.aConfirmer > 1 ? "s" : ""} prévu{kpis.aConfirmer > 1 ? "s" : ""} dépassé{kpis.aConfirmer > 1 ? "s" : ""} : le joueur reste compté absent de l&apos;Effectif tant que la logistique n&apos;a pas confirmé son retour.
        </p>
      ) : null}

      <nav className="lg-onglets cp-vues" aria-label="Vues">
        {VUES.map((v) => (
          <button key={v.id} type="button" data-active={vue === v.id ? "true" : "false"} onClick={() => setVue(v.id)}>
            {v.label}
            {compte(v.id) ? <span className="lg-badge">{compte(v.id)}</span> : null}
          </button>
        ))}
      </nav>

      <div className="cp-filtres">
        <input className="v3-input cp-recherche" type="search" placeholder="Rechercher un joueur, un tournoi, une ville…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher" />
        <div className="cp-chips" role="group" aria-label="Portée">
          {(["tous", "maroc", "international"] as const).map((p) => (
            <button key={p} type="button" data-active={portee === p ? "true" : "false"} onClick={() => setPortee(p)}>
              {p === "tous" ? "Tous" : p === "maroc" ? "Maroc" : "International"}
            </button>
          ))}
        </div>
        <select className="v3-input" value={circuit} onChange={(e) => setCircuit(e.target.value)} aria-label="Circuit">
          <option value="">Circuit : tous</option>
          {circuits.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select className="v3-input" value={pays} onChange={(e) => setPays(e.target.value)} aria-label="Pays">
          <option value="">Pays : tous</option>
          {paysListe.map(([code, nom]) => (
            <option key={code} value={code}>
              {nom}
            </option>
          ))}
        </select>
        {vue === "historique" || vue === "stats" ? (
          <select className="v3-input" value={annee} onChange={(e) => setAnnee(e.target.value)} aria-label="Année">
            {annees.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        ) : null}
      </div>

      {vue !== "stats" ? (
        <>
          <button type="button" className="v3-btn v3-btn-ghost cp-carte-toggle" onClick={() => setCarte((c) => !c)} aria-expanded={carte}>
            🗺️ {carte ? "Masquer la carte" : "Afficher la carte"} · {new Set(carteDepl.map((d) => `${d.tournoi.lat}:${d.tournoi.lng}`)).size} destination{new Set(carteDepl.map((d) => `${d.tournoi.lat}:${d.tournoi.lng}`)).size > 1 ? "s" : ""}
          </button>
          {carte ? <CompetitionMap deplacements={carteDepl} onOpen={(d) => setDetailId(d.id)} /> : null}

          {liste.length ? (
            <div className="cp-grille">
              {liste.map(({ d, statut }) => (
                <Fiche key={d.id} d={d} statut={statut} today={today} onOpen={() => setDetailId(d.id)} />
              ))}
            </div>
          ) : (
            <p className="lg-vide cp-vide">
              {vue === "cours" ? "Aucun joueur en compétition actuellement." : vue === "avenir" ? "Aucun départ programmé." : `Aucun déplacement terminé en ${annee}.`}
              {droits.ajouter && vue !== "historique" ? " Utilisez « Nouveau déplacement » pour en créer un." : ""}
            </p>
          )}
        </>
      ) : (
        <Statistiques stats={stats} annee={annee} />
      )}

      {detail ? (
        <Detail
          key={detail.id}
          d={detail}
          statut={compStatut(detail, today)}
          load={load}
          onClose={() => setDetailId(null)}
          onEdit={() => {
            setDetailId(null);
            setForm({ initial: detail });
          }}
          onDone={(msg) => {
            setToast(msg);
            router.refresh();
          }}
          onDeleted={() => {
            setDetailId(null);
            setToast("Déplacement supprimé");
            router.refresh();
          }}
        />
      ) : null}

      {form ? (
        <DeplacementForm
          key={form.initial?.id ?? "nouveau"}
          load={load}
          initial={form.initial}
          onClose={() => setForm(null)}
          onSaved={(m) => {
            setForm(null);
            setToast(m);
            router.refresh();
          }}
        />
      ) : null}
      {toast ? <div className="heb-toast">{toast}</div> : null}
    </div>
  );
}

function Fiche({ d, statut, today, onOpen }: { d: CompDepl; statut: CompStatut; today: string; onOpen: () => void }) {
  const alerte = compRetourAConfirmer(d, today);
  return (
    <button type="button" className={`cp-fiche${alerte ? " is-alerte" : ""}`} onClick={onOpen}>
      <span className="cp-fiche-tete">
        <Avatar nom={d.joueurNom} photoUrl={d.photoUrl} type="joueur" size={40} />
        <span className="cp-fiche-nom">
          <strong>{d.joueurNom}</strong>
          <small>{d.categorieJoueur ?? "Joueur"}</small>
        </span>
        <StatutChip statut={statut} />
      </span>
      <span className="cp-fiche-tournoi">
        <strong>{d.tournoi.nom}</strong>
        <span className="cp-tags">
          <span className="cp-tag">{d.tournoi.circuit}</span>
          {d.tournoi.categorie ? <span className="cp-tag">{d.tournoi.categorie}</span> : null}
        </span>
      </span>
      <span className="cp-fiche-lieu">
        <Flag code={d.tournoi.paysCode} /> {compDestination(d.tournoi)}
      </span>
      <span className="cp-fiche-dates">
        <span>
          <small>Départ</small>
          <b>{compDate(d.depart)}</b>
        </span>
        <span>
          <small>Compétition</small>
          <b>{compPeriode(d.tournoi.debut, d.tournoi.fin)}</b>
        </span>
        <span>
          <small>{d.retourConfirme ? "Retour confirmé" : "Retour prévu"}</small>
          <b className={alerte ? "is-rouge" : ""}>{compDate(d.retourConfirme ?? d.retourPrevu)}</b>
        </span>
      </span>
      {d.suivant || d.precedentNom ? (
        <span className="cp-fiche-pied">
          <span>🔗 {d.suivant ? `Enchaîne avec « ${d.suivant.nom} » (pas de retour entre les deux)` : `Fait suite à « ${d.precedentNom} »`}</span>
        </span>
      ) : null}
      {d.coachNom || d.stade || d.resultat ? (
        <span className="cp-fiche-pied">
          {d.coachNom ? <span>🧑‍🏫 {d.coachNom}</span> : null}
          {d.stade || d.resultat ? <span>🎾 {[d.stade, d.resultat].filter(Boolean).join(" · ")}</span> : null}
        </span>
      ) : null}
    </button>
  );
}

function Detail({
  d,
  statut,
  load,
  onClose,
  onEdit,
  onDone,
  onDeleted,
}: {
  d: CompDepl;
  statut: CompStatut;
  load: CompLoad;
  onClose: () => void;
  onEdit: () => void;
  onDone: (m: string) => void;
  onDeleted: () => void;
}) {
  const { droits, today } = load;
  const [retourPrevu, setRetourPrevu] = useState(d.retourPrevu);
  const [confirme, setConfirme] = useState(d.retourConfirme ?? today);
  const [stade, setStade] = useState(d.stade ?? "");
  const [resultat, setResultat] = useState(d.resultat ?? "");
  const [note, setNote] = useState(d.note ?? "");
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  async function agir(fn: () => Promise<{ ok: boolean; error: string | null }>, msg: string) {
    setErreur(null);
    setOccupe(true);
    const r = await fn();
    setOccupe(false);
    if (!r.ok) return setErreur(r.error ?? "Erreur.");
    onDone(msg);
  }

  return (
    <Feuille
      titre={d.joueurNom}
      sousTitre={`${d.tournoi.nom} · ${compDestination(d.tournoi)}`}
      onClose={onClose}
      pied={
        droits.modifier || droits.supprimer ? (
          <div className="cp-actions-pied">
            {droits.modifier ? (
              <button type="button" className="v3-btn" onClick={onEdit}>
                Modifier le déplacement
              </button>
            ) : null}
            {droits.modifier ? (
              <button
                type="button"
                className="v3-btn v3-btn-ghost"
                disabled={occupe}
                onClick={() => agir(() => majDeplacementAction(d.id, { annule: !d.annule }), d.annule ? "Déplacement rétabli" : "Déplacement annulé")}
              >
                {d.annule ? "Rétablir" : "Annuler le déplacement"}
              </button>
            ) : null}
            {droits.supprimer ? (
              <button
                type="button"
                className="v3-btn v3-btn-ghost heb-danger"
                disabled={occupe}
                onClick={async () => {
                  if (!window.confirm("Supprimer définitivement ce déplacement ? (préférez « Annuler le déplacement » pour garder l'historique)")) return;
                  const r = await supprimerDeplacementAction(d.id);
                  if (!r.ok) return setErreur(r.error);
                  onDeleted();
                }}
              >
                Supprimer
              </button>
            ) : null}
          </div>
        ) : undefined
      }
    >
      <div className="cp-detail-tete">
        <Avatar nom={d.joueurNom} photoUrl={d.photoUrl} type="joueur" size={52} />
        <div>
          <StatutChip statut={statut} />
          <p className="cp-detail-cat">{d.categorieJoueur ?? "Joueur"}</p>
        </div>
      </div>
      <dl className="cp-dl">
        <dt>Tournoi</dt>
        <dd>
          {d.tournoi.nom} · {d.tournoi.circuit}
          {d.tournoi.categorie ? ` ${d.tournoi.categorie}` : ""}
        </dd>
        <dt>Destination</dt>
        <dd>
          <Flag code={d.tournoi.paysCode} /> {compDestination(d.tournoi)}
        </dd>
        <dt>Départ du Centre</dt>
        <dd>{compDateLongue(d.depart)}</dd>
        <dt>Compétition</dt>
        <dd>
          {compDateLongue(d.tournoi.debut)} → {compDateLongue(d.tournoi.fin)}
        </dd>
        <dt>Retour prévu</dt>
        <dd>{compDateLongue(d.retourPrevu)}</dd>
        <dt>Retour confirmé</dt>
        <dd>{d.retourConfirme ? compDateLongue(d.retourConfirme) : "Non confirmé"}</dd>
        {d.suivant || d.precedentNom ? (
          <>
            <dt>Enchaînement</dt>
            <dd>{d.suivant ? `Puis « ${d.suivant.nom} » dès le ${compDateLongue(d.suivant.depart)} : pas de retour au Centre entre les deux.` : `Fait suite à « ${d.precedentNom} » sans retour au Centre.`}</dd>
          </>
        ) : null}
        <dt>Encadrement</dt>
        <dd>
          {d.encadrement.length ? (
            <ul className="cp-equipe-lecture">
              {d.encadrement.map((e) => (
                <li key={`${e.entraineurId ?? e.nom}`}>
                  {e.nom} <small>· {e.role}</small>
                </li>
              ))}
            </ul>
          ) : (
            (d.coachNom ?? "—")
          )}
        </dd>
      </dl>

      {droits.modifier ? (
        <>
          <section className="cp-bloc">
            <p className="cp-bloc-titre">Retour au Centre National</p>
            <div className="cp-duo">
              <Champ label="Retour prévu (prolonger / raccourcir)">
                <input className="v3-input" type="date" value={retourPrevu} min={d.depart} onChange={(e) => setRetourPrevu(e.target.value)} />
              </Champ>
              <div className="cp-btn-align">
                <button type="button" className="v3-btn" disabled={occupe || retourPrevu === d.retourPrevu} onClick={() => agir(() => majDeplacementAction(d.id, { retourPrevu }), "Séjour mis à jour ✓")}>
                  Mettre à jour
                </button>
              </div>
            </div>
            <div className="cp-duo">
              <Champ label="Date de retour constatée" aide="Seule cette confirmation remet le joueur au Centre dans l'Effectif.">
                <input className="v3-input" type="date" value={confirme} min={d.depart} onChange={(e) => setConfirme(e.target.value)} />
              </Champ>
              <div className="cp-btn-align">
                {d.retourConfirme ? (
                  <button type="button" className="v3-btn v3-btn-ghost" disabled={occupe} onClick={() => agir(() => majDeplacementAction(d.id, { retourConfirme: null }), "Confirmation retirée")}>
                    Retirer la confirmation
                  </button>
                ) : (
                  <button type="button" className="v3-btn v3-btn-primary" disabled={occupe} onClick={() => agir(() => majDeplacementAction(d.id, { retourConfirme: confirme }), "Retour confirmé ✓")}>
                    Confirmer le retour
                  </button>
                )}
              </div>
            </div>
          </section>
          <section className="cp-bloc">
            <p className="cp-bloc-titre">Suivi sportif</p>
            <div className="cp-duo">
              <Champ label="Stade atteint">
                <input className="v3-input" value={stade} onChange={(e) => setStade(e.target.value)} placeholder="Quart de finale…" />
              </Champ>
              <Champ label="Dernier résultat">
                <input className="v3-input" value={resultat} onChange={(e) => setResultat(e.target.value)} placeholder="V 6-3 6-4" />
              </Champ>
            </div>
            <button type="button" className="v3-btn" disabled={occupe || (stade === (d.stade ?? "") && resultat === (d.resultat ?? ""))} onClick={() => agir(() => majDeplacementAction(d.id, { stade, resultat }), "Résultat enregistré ✓")}>
              Enregistrer le suivi
            </button>
          </section>
        </>
      ) : d.stade || d.resultat ? (
        <dl className="cp-dl">
          <dt>Stade / résultat</dt>
          <dd>{[d.stade, d.resultat].filter(Boolean).join(" · ")}</dd>
        </dl>
      ) : null}

      {droits.interneVoir ? (
        <section className="cp-bloc">
          <p className="cp-bloc-titre">🔒 Observation interne</p>
          <textarea className="v3-input" rows={2} value={note} readOnly={!droits.interneModifier} onChange={(e) => setNote(e.target.value)} />
          {droits.interneModifier ? (
            <button type="button" className="v3-btn" disabled={occupe || note === (d.note ?? "")} onClick={() => agir(() => saveNoteInterneAction(d.id, note), "Observation enregistrée ✓")}>
              Enregistrer l&apos;observation
            </button>
          ) : null}
        </section>
      ) : null}
      {erreur ? <p className="lg-erreur">{erreur}</p> : null}
    </Feuille>
  );
}

function Statistiques({ stats, annee }: { stats: ReturnType<typeof compStatsAnnee>; annee: string }) {
  const maxCat = Math.max(1, ...stats.categories.map((c) => c.n));
  return (
    <div className="cp-stats">
      <section className="cp-kpis" aria-label={`Synthèse ${annee}`}>
        <Kpi label={`Compétitions ${annee}`} valeur={stats.total.competitions} ton="vert" />
        <Kpi label="Jours en déplacement" valeur={stats.total.jours} ton="or" />
        <Kpi label="Pays visités" valeur={stats.total.pays} ton="bleu" />
        <Kpi label="Semaines en compétition" valeur={stats.total.semaines} />
      </section>
      {stats.joueurs.length ? (
        <section className="cp-tableau" aria-label="Activité par joueur">
          <div className="cp-tr cp-th">
            <span>Joueur</span>
            <span title="Compétitions">Comp.</span>
            <span title="Jours en déplacement">Jours</span>
            <span title="Nationales / internationales">Nat. / Int.</span>
            <span title="Pays visités">Pays</span>
            <span title="Semaines en compétition">Sem.</span>
          </div>
          {stats.joueurs.map((j) => (
            <div key={j.joueurId} className="cp-tr">
              <strong>{j.nom}</strong>
              <span>{j.competitions}</span>
              <span>{j.jours}</span>
              <span>
                {j.nationales} / {j.internationales}
              </span>
              <span>{j.pays}</span>
              <span>{j.semaines}</span>
            </div>
          ))}
        </section>
      ) : (
        <p className="lg-vide cp-vide">Aucune compétition enregistrée en {annee}.</p>
      )}
      {stats.categories.length ? (
        <section className="cp-repart" aria-label="Répartition par catégorie">
          <p className="cp-bloc-titre">Répartition par catégorie de tournoi</p>
          {stats.categories.map((c) => (
            <div key={c.label} className="cp-barre">
              <span>{c.label}</span>
              <i style={{ width: `${(c.n / maxCat) * 100}%` }} />
              <b>{c.n}</b>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}
