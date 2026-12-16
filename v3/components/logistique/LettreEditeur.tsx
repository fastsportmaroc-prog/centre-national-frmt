"use client";

import { useMemo, useState } from "react";
import { ajouterCoachAction, ajouterJoueurAction } from "@/v3/lib/catalogue-actions";
import { V3_CATEGORIES_AGE } from "@/v3/lib/catalogue";
import { saveLettreAction, type LogLettreInput, type LogLigneInput } from "@/v3/lib/logistique-actions";
import {
  LOG_QUALITES,
  logDH,
  logMontantLigne,
  logNuits,
  type LogEtablissement,
  type LogLettre,
  type LogPersonne,
} from "@/v3/lib/logistique-types";
import { Champ, Feuille, MUTED, ROUGE, VERT } from "./ui";

type LigneEdit = LogLigneInput & { cle: string; recherche: string };

let compteur = 0;
const nouvelleCle = () => `n${++compteur}-${Date.now()}`;

function ligneVide(etab: LogEtablissement | null, base?: Partial<LigneEdit>): LigneEdit {
  return {
    cle: nouvelleCle(),
    id: null,
    beneficiaireType: "joueur",
    personneKey: "",
    nomLibre: "",
    qualite: "Joueur",
    dateArrivee: "",
    dateDepart: "",
    typeChambre: "individuelle",
    prixNuit: etab?.tarifDefaut ?? 500,
    observations: "",
    statut: "active",
    recherche: "",
    ...base,
  };
}

export function LettreEditeur({
  lettre,
  etablissements,
  personnes: personnesInit,
  today,
  onClose,
  onSaved,
}: {
  lettre: LogLettre | null;
  etablissements: LogEtablissement[];
  personnes: LogPersonne[];
  today: string;
  onClose: () => void;
  onSaved: (id: string, apercu: boolean) => void;
}) {
  const actifs = etablissements.filter((e) => e.actif || e.id === lettre?.etablissementId);
  const [personnes, setPersonnes] = useState(personnesInit);
  const [etabId, setEtabId] = useState<string | null>(lettre?.etablissementId ?? actifs[0]?.id ?? null);
  const etab = etablissements.find((e) => e.id === etabId) ?? null;
  const [dateLettre, setDateLettre] = useState(lettre?.dateLettre ?? today);
  const [objet, setObjet] = useState(lettre?.objet ?? "Réservation d'hébergement – Centre National de Tennis");
  const [afficherTarifs, setAfficherTarifs] = useState(lettre?.afficherTarifs ?? false);
  const [observations, setObservations] = useState(lettre?.observations ?? "");
  const [notesInternes, setNotesInternes] = useState(lettre?.notesInternes ?? "");
  const [email, setEmail] = useState(lettre?.emailDestinataire ?? etab?.email ?? "");
  const [lignes, setLignes] = useState<LigneEdit[]>(() =>
    lettre?.lignes.length
      ? lettre.lignes.map((l) => ({
          cle: l.id,
          id: l.id,
          beneficiaireType: l.beneficiaireType,
          personneKey: l.joueurId ? `j:${l.joueurId}` : l.entraineurId ? `e:${l.entraineurId}` : "",
          nomLibre: l.nomLibre ?? "",
          qualite: l.qualite ?? (l.beneficiaireType === "joueur" ? "Joueur" : "Staff"),
          dateArrivee: l.dateArrivee,
          dateDepart: l.dateDepart,
          typeChambre: l.typeChambre,
          prixNuit: l.prixNuit,
          observations: l.observations ?? "",
          statut: l.statut,
          recherche: "",
        }))
      : [ligneVide(etab)]
  );
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [nouvelle, setNouvelle] = useState<{ cle: string; type: "joueur" | "staff"; prenom: string; nom: string; categorie: string; sexe: string } | null>(null);
  const [lignesPlie, setLignesPlie] = useState<Set<string>>(new Set());

  const parKey = useMemo(() => new Map(personnes.map((p) => [p.key, p])), [personnes]);
  const actives = lignes.filter((l) => l.statut === "active");
  const totalNuits = actives.reduce((s, l) => s + logNuits(l.dateArrivee, l.dateDepart), 0);
  const totalMontant = actives.reduce((s, l) => s + logMontantLigne({ ...l, prixNuit: Number(l.prixNuit) || 0 }), 0);
  const verrouillee = lettre?.statut === "annulee";
  const active = lettre && lettre.statut !== "brouillon" && lettre.statut !== "annulee";

  const maj = (cle: string, patch: Partial<LigneEdit>) => setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, ...patch } : l)));

  function choisir(cle: string, key: string) {
    const p = parKey.get(key);
    const l = lignes.find((x) => x.cle === cle);
    maj(cle, {
      personneKey: key,
      nomLibre: "",
      recherche: "",
      beneficiaireType: p?.type ?? l?.beneficiaireType ?? "joueur",
      qualite: p?.type === "staff" ? (p.fonction && LOG_QUALITES.includes(p.fonction) ? p.fonction : "Coach") : "Joueur",
    });
  }

  function dupliquer(l: LigneEdit) {
    const i = lignes.findIndex((x) => x.cle === l.cle);
    const copie = { ...l, cle: nouvelleCle(), id: null, personneKey: "", nomLibre: "", recherche: "", statut: "active" as const };
    setLignes((ls) => [...ls.slice(0, i + 1), copie, ...ls.slice(i + 1)]);
  }

  function retirer(l: LigneEdit) {
    if (l.id && active) {
      // ligne déjà transmise : annulée (historique conservé)
      maj(l.cle, { statut: l.statut === "annulee" ? "active" : "annulee" });
    } else {
      setLignes((ls) => (ls.length > 1 ? ls.filter((x) => x.cle !== l.cle) : [ligneVide(etab)]));
    }
  }

  async function creerPersonne() {
    if (!nouvelle) return;
    setErreur(null);
    const r =
      nouvelle.type === "joueur"
        ? await ajouterJoueurAction({ prenom: nouvelle.prenom, nom: nouvelle.nom, categorieAge: nouvelle.categorie, sexe: nouvelle.sexe })
        : await ajouterCoachAction({ prenom: nouvelle.prenom, nom: nouvelle.nom });
    if (!r.ok || !r.personne) {
      setErreur(r.error ?? "Création impossible.");
      return;
    }
    const id = r.personne.id;
    const key = `${nouvelle.type === "joueur" ? "j" : "e"}:${id}`;
    const prenom = r.personne.prenom ?? nouvelle.prenom;
    const nomF = r.personne.nom ?? nouvelle.nom;
    setPersonnes((ps) => [
      ...ps,
      { key, type: nouvelle.type, id, nom: `${prenom} ${nomF.toUpperCase()}`, prenom, nomFamille: nomF.toUpperCase(), fonction: null, categorie: null, photoUrl: null },
    ]);
    maj(nouvelle.cle, { personneKey: key, nomLibre: "", beneficiaireType: nouvelle.type, qualite: nouvelle.type === "joueur" ? "Joueur" : "Coach" });
    setNouvelle(null);
  }

  async function enregistrer(apercu: boolean) {
    setPending(true);
    setErreur(null);
    const input: LogLettreInput = {
      id: lettre?.id ?? null,
      etablissementId: etabId,
      dateLettre,
      objet,
      afficherTarifs,
      observations,
      notesInternes,
      emailDestinataire: email,
      lignes: lignes.map((l) => ({
        id: l.id ?? null,
        beneficiaireType: l.beneficiaireType,
        personneKey: l.personneKey,
        nomLibre: l.nomLibre,
        qualite: l.qualite,
        dateArrivee: l.dateArrivee,
        dateDepart: l.dateDepart,
        typeChambre: l.typeChambre,
        prixNuit: Number(l.prixNuit) || 0,
        observations: l.observations,
        statut: l.statut,
      })),
    };
    const r = await saveLettreAction(input);
    setPending(false);
    if (!r.ok || !r.id) {
      setErreur(r.error ?? "Enregistrement impossible.");
      return;
    }
    onSaved(r.id, apercu);
  }

  return (
    <Feuille
      large
      titre={lettre ? `Lettre ${lettre.reference}` : "Nouvelle lettre d'hébergement"}
      sousTitre={
        active
          ? "Lettre déjà transmise : vos modifications mettent à jour l'Hébergement et l'Effectif, sans doublon."
          : "Brouillon : rien n'est transmis à l'Hébergement ni à l'Effectif avant validation."
      }
      onClose={onClose}
      pied={
        <>
          {erreur ? <p className="lg-erreur">{erreur}</p> : null}
          <div className="lg-pied-totaux">
            <span>
              <b>{actives.length}</b> personne{actives.length > 1 ? "s" : ""} · <b>{totalNuits}</b> nuitée{totalNuits > 1 ? "s" : ""}
            </span>
            <span title="Montant interne, non imprimé sauf option">
              Prévisionnel : <b>{logDH(totalMontant)}</b>
            </span>
          </div>
          <div className="lg-pied-actions">
            <button type="button" className="v3-btn v3-btn-ghost" onClick={onClose} disabled={pending}>
              Fermer
            </button>
            <button type="button" className="v3-btn v3-btn-ghost" onClick={() => void enregistrer(false)} disabled={pending || verrouillee}>
              {pending ? "Enregistrement…" : "Enregistrer"}
            </button>
            <button type="button" className="v3-btn v3-btn-primary" onClick={() => void enregistrer(true)} disabled={pending || verrouillee}>
              Enregistrer et prévisualiser
            </button>
          </div>
        </>
      }
    >
      <div className="lg-grille-2">
        <Champ label="Établissement">
          <select
            className="v3-input"
            value={etabId ?? ""}
            onChange={(e) => {
              setEtabId(e.target.value || null);
              const nouveau = etablissements.find((x) => x.id === e.target.value);
              if (nouveau?.email && !email) setEmail(nouveau.email ?? "");
            }}
          >
            {actifs.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nom}
              </option>
            ))}
          </select>
        </Champ>
        <Champ label="Date de la lettre">
          <input type="date" className="v3-input" value={dateLettre} onChange={(e) => setDateLettre(e.target.value)} />
        </Champ>
      </div>
      <Champ label="Objet">
        <input className="v3-input" value={objet} onChange={(e) => setObjet(e.target.value)} />
      </Champ>

      <div className="lg-lignes-head">
        <p className="lg-section-titre">Personnes à héberger</p>
        <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setLignes((ls) => [...ls, ligneVide(etab, ls.length ? { dateArrivee: ls[ls.length - 1]!.dateArrivee, dateDepart: ls[ls.length - 1]!.dateDepart } : {})])}>
          + Ajouter une personne
        </button>
      </div>

      <div className="lg-lignes">
        {lignes.map((l, i) => {
          const p = l.personneKey ? parKey.get(l.personneKey) : null;
          const nuits = logNuits(l.dateArrivee, l.dateDepart);
          const montant = logMontantLigne({ ...l, prixNuit: Number(l.prixNuit) || 0 });
          const filtre = l.recherche.trim().toLowerCase();
          const options = personnes
            .filter((x) => x.type === l.beneficiaireType)
            .filter((x) => !filtre || x.nom.toLowerCase().includes(filtre))
            .slice(0, filtre ? 40 : 400);
          const datesKo = l.dateArrivee && l.dateDepart && l.dateDepart <= l.dateArrivee;
          const plie = lignesPlie.has(l.cle);
          return (
            <div key={l.cle} className={`lg-ligne ${l.statut === "annulee" ? "is-annulee" : ""}`}>
              <div className="lg-ligne-head">
                <span className="lg-ligne-num">{i + 1}</span>
                <strong className="lg-ligne-nom">{p?.nom ?? (l.nomLibre.trim() || "Personne à choisir")}</strong>
                {l.statut === "annulee" ? <span className="lg-chip" style={{ background: "#fee2e2", color: ROUGE }}>Annulée</span> : null}
                <span className="lg-ligne-meta">{nuits ? `${nuits} nuit${nuits > 1 ? "s" : ""} · ${logDH(montant)}` : ""}</span>
                <button type="button" className="lg-mini" onClick={() => setLignesPlie((s) => { const n = new Set(s); if (n.has(l.cle)) n.delete(l.cle); else n.add(l.cle); return n; })} aria-label={plie ? "Déplier" : "Replier"}>
                  {plie ? "▾" : "▴"}
                </button>
              </div>
              {plie ? null : (
                <>
                  <div className="lg-seg" role="group" aria-label="Type">
                    {(["joueur", "staff"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        data-active={l.beneficiaireType === t ? "true" : "false"}
                        onClick={() => maj(l.cle, { beneficiaireType: t, personneKey: "", qualite: t === "joueur" ? "Joueur" : "Coach" })}
                      >
                        {t === "joueur" ? "Joueur" : "Coach / staff"}
                      </button>
                    ))}
                  </div>
                  <div className="lg-grille-2">
                    <Champ label="Rechercher">
                      <input className="v3-input" placeholder="Tapez un nom…" value={l.recherche} onChange={(e) => maj(l.cle, { recherche: e.target.value })} />
                    </Champ>
                    <Champ label="Personne">
                      <select className="v3-input" value={l.personneKey || (l.nomLibre ? "__libre" : "")} onChange={(e) => (e.target.value === "__libre" ? maj(l.cle, { personneKey: "", nomLibre: l.nomLibre || " " }) : e.target.value === "__nouvelle" ? setNouvelle({ cle: l.cle, type: l.beneficiaireType, prenom: "", nom: "", categorie: "U14", sexe: "M" }) : choisir(l.cle, e.target.value))}>
                        <option value="">— Choisir —</option>
                        {p && !options.some((o) => o.key === p.key) ? <option value={p.key}>{p.nom}</option> : null}
                        {options.map((o) => (
                          <option key={o.key} value={o.key}>
                            {o.nom}
                            {o.categorie ? ` · ${o.categorie}` : o.fonction ? ` · ${o.fonction}` : ""}
                          </option>
                        ))}
                        <option value="__libre">Autre personne (nom libre)</option>
                        <option value="__nouvelle">+ Créer une nouvelle fiche…</option>
                      </select>
                    </Champ>
                  </div>
                  {!l.personneKey && l.nomLibre ? (
                    <Champ label="Nom et prénom">
                      <input className="v3-input" placeholder="Prénom NOM" value={l.nomLibre.trimStart()} onChange={(e) => maj(l.cle, { nomLibre: e.target.value })} />
                    </Champ>
                  ) : null}
                  <div className="lg-grille-3">
                    <Champ label="Arrivée">
                      <input type="date" className="v3-input" value={l.dateArrivee} onChange={(e) => maj(l.cle, { dateArrivee: e.target.value })} />
                    </Champ>
                    <Champ label="Départ">
                      <input type="date" className="v3-input" value={l.dateDepart} min={l.dateArrivee || undefined} onChange={(e) => maj(l.cle, { dateDepart: e.target.value })} />
                    </Champ>
                    <Champ label="Qualité">
                      <select className="v3-input" value={l.qualite} onChange={(e) => maj(l.cle, { qualite: e.target.value })}>
                        {[...new Set([...LOG_QUALITES, l.qualite].filter(Boolean))].map((q) => (
                          <option key={q}>{q}</option>
                        ))}
                      </select>
                    </Champ>
                    <Champ label="Chambre">
                      <select className="v3-input" value={l.typeChambre} onChange={(e) => maj(l.cle, { typeChambre: e.target.value as LigneEdit["typeChambre"] })}>
                        <option value="individuelle">Individuelle</option>
                        <option value="double">Double (partagée)</option>
                      </select>
                    </Champ>
                    <Champ label="Tarif / nuitée (DH)">
                      <input type="number" min={0} step={10} inputMode="decimal" className="v3-input" value={l.prixNuit} onChange={(e) => maj(l.cle, { prixNuit: Number(e.target.value) })} />
                    </Champ>
                    <Champ label="Nuitées">
                      <div className="lg-calc" style={{ color: datesKo ? ROUGE : VERT }}>
                        {datesKo ? "Départ avant l'arrivée" : nuits ? `${nuits} · ${logDH(montant)}` : "—"}
                      </div>
                    </Champ>
                  </div>
                  <Champ label="Observation (interne)">
                    <input className="v3-input" value={l.observations} onChange={(e) => maj(l.cle, { observations: e.target.value })} placeholder="Ex. arrivée tardive, régime…" />
                  </Champ>
                  <div className="lg-ligne-actions">
                    <button type="button" className="lg-lien" onClick={() => dupliquer(l)}>
                      Dupliquer les dates
                    </button>
                    <button type="button" className="lg-lien" style={{ color: ROUGE }} onClick={() => retirer(l)}>
                      {l.id && active ? (l.statut === "annulee" ? "Réactiver" : "Annuler cette réservation") : "Retirer"}
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      <Champ label="Observations imprimées sur la lettre" aide="Facultatif — apparaissent sur la lettre officielle.">
        <textarea className="v3-input" rows={2} value={observations} onChange={(e) => setObservations(e.target.value)} />
      </Champ>
      <label className="lg-case">
        <input type="checkbox" checked={afficherTarifs} onChange={(e) => setAfficherTarifs(e.target.checked)} />
        <span>
          Afficher les tarifs et le montant sur la lettre officielle <span style={{ color: MUTED }}>(désactivé par défaut : informations internes)</span>
        </span>
      </label>
      <div className="lg-grille-2">
        <Champ label="E-mail de l'établissement">
          <input type="email" className="v3-input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="reservation@…" />
        </Champ>
        <Champ label="Notes internes" aide="Jamais imprimées.">
          <input className="v3-input" value={notesInternes} onChange={(e) => setNotesInternes(e.target.value)} />
        </Champ>
      </div>

      {nouvelle ? (
        <div className="lg-nouvelle">
          <p className="lg-section-titre">Nouvelle fiche {nouvelle.type === "joueur" ? "joueur" : "coach / staff"}</p>
          <div className="lg-grille-2">
            <Champ label="Prénom">
              <input className="v3-input" value={nouvelle.prenom} onChange={(e) => setNouvelle({ ...nouvelle, prenom: e.target.value })} />
            </Champ>
            <Champ label="Nom">
              <input className="v3-input" value={nouvelle.nom} onChange={(e) => setNouvelle({ ...nouvelle, nom: e.target.value })} />
            </Champ>
            {nouvelle.type === "joueur" ? (
              <>
                <Champ label="Catégorie">
                  <select className="v3-input" value={nouvelle.categorie} onChange={(e) => setNouvelle({ ...nouvelle, categorie: e.target.value })}>
                    {V3_CATEGORIES_AGE.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </Champ>
                <Champ label="Sexe">
                  <select className="v3-input" value={nouvelle.sexe} onChange={(e) => setNouvelle({ ...nouvelle, sexe: e.target.value })}>
                    <option value="M">Garçon</option>
                    <option value="F">Fille</option>
                  </select>
                </Champ>
              </>
            ) : null}
          </div>
          <div className="lg-ligne-actions">
            <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setNouvelle(null)}>
              Annuler
            </button>
            <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={() => void creerPersonne()}>
              Créer la fiche
            </button>
          </div>
        </div>
      ) : null}
    </Feuille>
  );
}
