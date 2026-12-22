"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { analyserConflitsAction, saveDeplacementsAction, type CompEncadrantInput, type CompLigneInput } from "@/v3/lib/competition-actions";
import { COMP_PAYS, COMP_VILLES } from "@/v3/lib/competition-geo";
import {
  COMP_CATEGORIES_TOURNOI,
  COMP_CIRCUITS,
  COMP_ROLES_ENCADREMENT,
  compAjouterJours,
  compDate,
  type CompDepl,
  type CompLoad,
  type CompTournoi,
} from "@/v3/lib/competition-types";
import { Avatar, Champ, Feuille } from "../logistique/ui";

type Ligne = { cle: string; id: string | null; joueurId: string; depart: string; retourPrevu: string; perso: boolean };

function norm(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/**
 * Création / modification d'un déplacement : un tournoi, un ou plusieurs joueurs, un coach.
 * Le tournoi n'est saisi qu'une fois ; chaque joueur reçoit ses dates par défaut (modifiables).
 */
export function DeplacementForm({
  load,
  initial,
  onClose,
  onSaved,
}: {
  load: CompLoad;
  initial: CompDepl | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const t0 = initial?.tournoi ?? null;
  const [tournoiId, setTournoiId] = useState<string | null>(t0?.id ?? null);
  const [nom, setNom] = useState(t0?.nom ?? "");
  const [circuit, setCircuit] = useState(t0?.circuit ?? "ITF");
  const [categorie, setCategorie] = useState(t0?.categorie ?? "");
  const [paysCode, setPaysCode] = useState(t0?.paysCode ?? "MA");
  const [ville, setVille] = useState(t0?.ville ?? "");
  const [debut, setDebut] = useState(t0?.debut ?? "");
  const [fin, setFin] = useState(t0?.fin ?? "");
  const [equipe, setEquipe] = useState<{ cle: string; entraineurId: string | null; nomLibre: string; role: string }[]>(
    (initial?.encadrement?.length
      ? initial.encadrement.map((e) => ({ entraineurId: e.entraineurId, nomLibre: e.entraineurId ? "" : e.nom, role: e.role }))
      : initial?.coachId
        ? [{ entraineurId: initial.coachId, nomLibre: "", role: "Coach" }]
        : []
    ).map((e, i) => ({ ...e, cle: `e${i}` })),
  );
  const [ajoutEnc, setAjoutEnc] = useState("");
  const [libre, setLibre] = useState("");
  const coachId = equipe.find((e) => e.entraineurId)?.entraineurId ?? "";
  const [note, setNote] = useState(initial?.note ?? "");
  const [lignes, setLignes] = useState<Ligne[]>(
    initial ? [{ cle: initial.id, id: initial.id, joueurId: initial.joueurId, depart: initial.depart, retourPrevu: initial.retourPrevu, perso: true }] : [],
  );
  const [recherche, setRecherche] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [alertes, setAlertes] = useState<string[]>([]);
  const [envoi, setEnvoi] = useState(false);

  const pays = COMP_PAYS.find((p) => p[0] === paysCode) ?? null;
  const villesPays = useMemo(() => COMP_VILLES.filter((v) => v[1] === paysCode), [paysCode]);
  const villeConnue = villesPays.find((v) => norm(v[0]) === norm(ville)) ?? null;
  const position = villeConnue ? { lat: villeConnue[2], lng: villeConnue[3] } : pays ? { lat: pays[2], lng: pays[3] } : { lat: null, lng: null };

  const departDefaut = debut ? compAjouterJours(debut, -1) : "";
  const retourDefaut = fin ? compAjouterJours(fin, 1) : "";

  // Les joueurs dont les dates n'ont pas été personnalisées suivent les dates du tournoi.
  useEffect(() => {
    setLignes((ls) => ls.map((l) => (l.perso ? l : { ...l, depart: departDefaut, retourPrevu: retourDefaut })));
  }, [departDefaut, retourDefaut]);

  const tournoisRecents = useMemo(
    () => [...load.tournois].sort((a, b) => b.debut.localeCompare(a.debut)).filter((t) => t.fin >= compAjouterJours(load.today, -30)),
    [load.tournois, load.today],
  );

  function choisirTournoi(id: string) {
    if (!id) {
      setTournoiId(null);
      return;
    }
    const t: CompTournoi | undefined = load.tournois.find((x) => x.id === id);
    if (!t) return;
    setTournoiId(t.id);
    setNom(t.nom);
    setCircuit(t.circuit);
    setCategorie(t.categorie ?? "");
    setPaysCode(t.paysCode ?? "MA");
    setVille(t.ville ?? "");
    setDebut(t.debut);
    setFin(t.fin);
  }

  const dejaChoisis = new Set(lignes.map((l) => l.joueurId));
  const suggestions = useMemo(() => {
    const q = norm(recherche.trim());
    return load.joueurs.filter((j) => !dejaChoisis.has(j.id) && (!q || norm(j.nom).includes(q))).slice(0, 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recherche, load.joueurs, lignes]);

  function ajouter(joueurId: string) {
    setLignes((ls) => [...ls, { cle: joueurId, id: null, joueurId, depart: departDefaut, retourPrevu: retourDefaut, perso: false }]);
    setRecherche("");
  }
  const maj = (cle: string, patch: Partial<Ligne>) => setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, ...patch, perso: true } : l)));

  const entrees: CompLigneInput[] = lignes.map((l) => ({ id: l.id, joueurId: l.joueurId, coachId, depart: l.depart, retourPrevu: l.retourPrevu }));
  const cleVerif = JSON.stringify(entrees);
  const dernier = useRef(0);
  useEffect(() => {
    const complet = entrees.length > 0 && entrees.every((l) => l.depart && l.retourPrevu && l.retourPrevu >= l.depart);
    if (!complet) {
      setAlertes([]);
      return;
    }
    const n = ++dernier.current;
    const h = window.setTimeout(async () => {
      const res = await analyserConflitsAction(entrees, tournoiId, debut && fin ? { debut, fin } : null);
      if (n === dernier.current) setAlertes(res);
    }, 450);
    return () => window.clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleVerif, tournoiId, debut, fin]);

  async function enregistrer() {
    setErreur(null);
    setEnvoi(true);
    const r = await saveDeplacementsAction({
      tournoi: {
        id: tournoiId,
        nom,
        circuit,
        categorie,
        ville,
        paysCode,
        paysNom: pays?.[1] ?? "",
        lat: position.lat,
        lng: position.lng,
        debut,
        fin,
      },
      lignes: entrees,
      note,
      encadrement: equipe.map((e) => ({ entraineurId: e.entraineurId, nomLibre: e.nomLibre, role: e.role })) satisfies CompEncadrantInput[],
    });
    setEnvoi(false);
    if (!r.ok) return setErreur(r.error ?? "Erreur.");
    onSaved(
      `${lignes.length > 1 ? `${lignes.length} déplacements enregistrés` : "Déplacement enregistré"} ✓${r.alertes?.length ? ` — ${r.alertes.length} alerte${r.alertes.length > 1 ? "s" : ""} à vérifier` : ""}`,
    );
  }

  const nomJoueur = (id: string) => load.joueurs.find((j) => j.id === id)?.nom ?? initial?.joueurNom ?? "Joueur";

  return (
    <Feuille
      titre={initial ? "Modifier le déplacement" : "Nouveau déplacement en compétition"}
      sousTitre="Le tournoi est saisi une fois ; l'Effectif et la Logistique se mettent à jour automatiquement."
      onClose={onClose}
      large
      pied={
        <>
          {erreur ? <p className="lg-erreur">{erreur}</p> : null}
          <button type="button" className="v3-btn v3-btn-primary" onClick={() => void enregistrer()} disabled={envoi}>
            {envoi ? "Enregistrement…" : initial ? "Enregistrer les modifications" : lignes.length > 1 ? `Enregistrer ${lignes.length} déplacements` : "Enregistrer"}
          </button>
        </>
      }
    >
      <section className="cp-bloc">
        <p className="cp-bloc-titre">1 · Tournoi</p>
        {!initial && tournoisRecents.length ? (
          <Champ label="Tournoi déjà saisi (pour ajouter d'autres joueurs sans tout ressaisir)">
            <select className="v3-input" value={tournoiId ?? ""} onChange={(e) => choisirTournoi(e.target.value)}>
              <option value="">— Nouveau tournoi —</option>
              {tournoisRecents.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nom} · {compDate(t.debut)}
                </option>
              ))}
            </select>
          </Champ>
        ) : null}
        <Champ label="Nom du tournoi">
          <input className="v3-input" value={nom} onChange={(e) => setNom(e.target.value)} placeholder="ex. ITF J100 Agadir" />
        </Champ>
        <div className="cp-duo">
          <Champ label="Circuit">
            <select className="v3-input" value={circuit} onChange={(e) => setCircuit(e.target.value)}>
              {COMP_CIRCUITS.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Champ>
          <Champ label="Catégorie du tournoi">
            <input className="v3-input" list="cp-cats" value={categorie} onChange={(e) => setCategorie(e.target.value)} placeholder="M25, J100, W35…" />
            <datalist id="cp-cats">
              {COMP_CATEGORIES_TOURNOI.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Champ>
        </div>
        <div className="cp-duo">
          <Champ label="Pays">
            <select className="v3-input" value={paysCode} onChange={(e) => { setPaysCode(e.target.value); setVille(""); }}>
              {COMP_PAYS.map((p) => (
                <option key={p[0]} value={p[0]}>
                  {p[1]}
                </option>
              ))}
            </select>
          </Champ>
          <Champ label="Ville" aide={!villeConnue && ville ? "Ville inconnue : le repère sera placé au centre du pays." : undefined}>
            <input className="v3-input" list="cp-villes" value={ville} onChange={(e) => setVille(e.target.value)} placeholder="Agadir" />
            <datalist id="cp-villes">
              {villesPays.map((v) => (
                <option key={v[0]} value={v[0]} />
              ))}
            </datalist>
          </Champ>
        </div>
        <div className="cp-duo">
          <Champ label="Début du tournoi">
            <input className="v3-input" type="date" value={debut} onChange={(e) => { setDebut(e.target.value); if (!fin || fin < e.target.value) setFin(e.target.value); }} />
          </Champ>
          <Champ label="Fin du tournoi">
            <input className="v3-input" type="date" value={fin} min={debut} onChange={(e) => setFin(e.target.value)} />
          </Champ>
        </div>
        {tournoiId && initial ? <p className="lg-champ-aide">Les dates et le lieu du tournoi sont communs à tous les joueurs inscrits.</p> : null}
      </section>

      <section className="cp-bloc">
        <p className="cp-bloc-titre">2 · Joueurs et dates de voyage</p>
        {lignes.map((l) => (
          <div key={l.cle} className="cp-ligne">
            <div className="cp-ligne-who">
              <Avatar nom={nomJoueur(l.joueurId)} photoUrl={initial?.joueurId === l.joueurId ? initial.photoUrl : null} type="joueur" size={30} />
              <strong>{nomJoueur(l.joueurId)}</strong>
              {!l.id ? (
                <button type="button" className="v3-btn v3-btn-ghost cp-retirer" onClick={() => setLignes((ls) => ls.filter((x) => x.cle !== l.cle))} aria-label={`Retirer ${nomJoueur(l.joueurId)}`}>
                  ✕
                </button>
              ) : null}
            </div>
            <div className="cp-duo">
              <Champ label="Départ du Centre">
                <input className="v3-input" type="date" value={l.depart} max={debut || undefined} onChange={(e) => maj(l.cle, { depart: e.target.value })} />
              </Champ>
              <Champ label="Retour prévu au CNE">
                <input className="v3-input" type="date" value={l.retourPrevu} min={l.depart} onChange={(e) => maj(l.cle, { retourPrevu: e.target.value })} />
              </Champ>
            </div>
          </div>
        ))}
        <Champ label={lignes.length ? "Ajouter un autre joueur" : "Rechercher un joueur"}>
          <input className="v3-input" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Nom ou prénom…" />
        </Champ>
        {recherche || !lignes.length ? (
          <div className="cp-suggest">
            {suggestions.map((j) => (
              <button key={j.id} type="button" className="cp-suggest-item" onClick={() => ajouter(j.id)}>
                <Avatar nom={j.nom} type="joueur" size={26} />
                <span>{j.nom}</span>
                {j.categorie ? <small>{j.categorie}</small> : null}
              </button>
            ))}
            {!suggestions.length ? <p className="lg-vide">Aucun joueur trouvé.</p> : null}
          </div>
        ) : null}
      </section>

      <section className="cp-bloc">
        <p className="cp-bloc-titre">3 · Encadrement</p>
        {equipe.length ? (
          <ul className="cp-equipe">
            {equipe.map((m) => {
              const nomM = m.entraineurId ? (load.coachs.find((c) => c.id === m.entraineurId)?.nom ?? "Coach") : m.nomLibre;
              return (
                <li key={m.cle} className="cp-equipe-ligne">
                  <span className="cp-equipe-nom">{nomM}</span>
                  <select className="v3-input" value={m.role} onChange={(e) => setEquipe((l) => l.map((x) => (x.cle === m.cle ? { ...x, role: e.target.value } : x)))} aria-label={`Rôle de ${nomM}`}>
                    {COMP_ROLES_ENCADREMENT.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="cp-equipe-retirer" onClick={() => setEquipe((l) => l.filter((x) => x.cle !== m.cle))} aria-label={`Retirer ${nomM}`}>
                    ✕
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="lg-vide">Aucune personne d'encadrement ajoutée.</p>
        )}
        <Champ label="Ajouter une personne de l'annuaire (coach, staff)">
          <select
            className="v3-input"
            value={ajoutEnc}
            onChange={(e) => {
              const id = e.target.value;
              if (id && !equipe.some((x) => x.entraineurId === id)) setEquipe((l) => [...l, { cle: `c${id}`, entraineurId: id, nomLibre: "", role: "Coach" }]);
              setAjoutEnc("");
            }}
          >
            <option value="">— Choisir —</option>
            {load.coachs
              .filter((c) => !equipe.some((x) => x.entraineurId === c.id))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom}
                </option>
              ))}
          </select>
        </Champ>
        <Champ label="Ou une autre personne (kiné extérieur, accompagnateur…)">
          <div className="cp-equipe-libre">
            <input className="v3-input" value={libre} onChange={(e) => setLibre(e.target.value)} placeholder="Prénom NOM" />
            <button
              type="button"
              className="v3-btn"
              disabled={!libre.trim()}
              onClick={() => {
                setEquipe((l) => [...l, { cle: `l${Date.now()}`, entraineurId: null, nomLibre: libre.trim(), role: "Accompagnateur" }]);
                setLibre("");
              }}
            >
              Ajouter
            </button>
          </div>
        </Champ>
        {load.droits.interneModifier ? (
          <Champ label="Observation interne (jamais visible des autres comptes)">
            <textarea className="v3-input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </Champ>
        ) : null}
      </section>

      {alertes.length ? (
        <section className="cp-alertes" aria-live="polite">
          <p className="cp-bloc-titre">⚠️ À vérifier (rien n'est supprimé automatiquement)</p>
          <ul>
            {alertes.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </Feuille>
  );
}
