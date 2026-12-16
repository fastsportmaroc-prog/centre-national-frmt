"use client";

import { useMemo, useState } from "react";
import { savePresenceLogAction, supprimerPresenceLogAction, type LogPresenceInput } from "@/v3/lib/logistique-actions";
import { logAjouterJours, logDateCourte, type LogPresence } from "@/v3/lib/logistique-types";
import { v3FusionnerPresences } from "@/v3/lib/presence-types";
import type { LogCtx } from "./LogistiqueView";
import { Avatar, Champ, Feuille, MUTED, ROUGE, Section, SourceChip } from "./ui";

const VIDE = (today: string): LogPresenceInput => ({ id: null, type: "staff", personneKey: "", nomLibre: "", fonction: "Coach", dateArrivee: today, dateDepart: "", note: "" });

export function PresencesOnglet({ load, ouvrirLettre, rafraichir }: LogCtx) {
  const t = load.today;
  const [form, setForm] = useState<LogPresenceInput | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [vue, setVue] = useState<"actuelles" | "toutes">("actuelles");
  const ligneParId = useMemo(() => new Map(load.lettres.flatMap((l) => l.lignes.map((x) => [x.id, l] as const))), [load.lettres]);

  const liste = load.presences
    .filter((p) => vue === "toutes" || !p.dateDepart || p.dateDepart >= t)
    .sort((a, b) => a.dateArrivee.localeCompare(b.dateArrivee));

  // Aperçu de ce que l'Effectif affiche (personnes uniques présentes, sans double comptage)
  const lundi = (() => {
    const d = new Date(`${t}T12:00:00Z`);
    const dow = d.getUTCDay();
    return logAjouterJours(t, dow === 0 ? -6 : 1 - dow);
  })();
  const fusion = v3FusionnerPresences(
    load.presences.map((p) => ({ ...p, joueurId: null, entraineurId: null, nomLibre: null, categorie: null }))
  );
  const semaine = Array.from({ length: 7 }, (_, i) => logAjouterJours(lundi, i));
  const parJour = semaine.map((d) => fusion.filter((p) => p.dateArrivee <= d && (!p.dateDepart || p.dateDepart >= d)).length);
  const doublons = load.presences.length - fusion.length;

  async function enregistrer() {
    if (!form) return;
    setPending(true);
    const r = await savePresenceLogAction(form);
    setPending(false);
    setMsg(r.ok ? { ok: true, t: "Période enregistrée — visible dans l'Effectif." } : { ok: false, t: r.error ?? "Erreur." });
    if (r.ok) {
      setForm(null);
      rafraichir();
    }
  }

  async function supprimer(id: string) {
    if (!window.confirm("Supprimer cette période de présence ?")) return;
    const r = await supprimerPresenceLogAction(id);
    setMsg(r.ok ? { ok: true, t: "Période supprimée." } : { ok: false, t: r.error ?? "Erreur." });
    if (r.ok) {
      setForm(null);
      rafraichir();
    }
  }

  function editer(p: LogPresence) {
    if (p.source === "lettre" && p.lettreLigneId) {
      const lettre = ligneParId.get(p.lettreLigneId);
      if (lettre) ouvrirLettre(lettre.id);
      return;
    }
    const key = p.personneKey.startsWith("l:") ? "" : p.personneKey;
    setForm({ id: p.id, type: p.type, personneKey: key, nomLibre: key ? "" : p.nom, fonction: p.fonction ?? "", dateArrivee: p.dateArrivee, dateDepart: p.dateDepart ?? "", note: p.note ?? "" });
  }

  return (
    <div className="lg-stack">
      <Section titre="Ce que l'Effectif affiche cette semaine">
        <div className="lg-semaine">
          {semaine.map((d, i) => (
            <div key={d} className={`lg-semaine-j ${d === t ? "is-today" : ""}`}>
              <span>{["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"][i]}</span>
              <b>{parJour[i]}</b>
            </div>
          ))}
        </div>
        <p className="lg-muted" style={{ margin: "8px 0 0" }}>
          Personnes uniques par jour. {doublons > 0 ? `${doublons} période(s) en chevauchement (lettre + billet + saisie) sont fusionnées : aucune personne n'est comptée deux fois.` : "Aucun chevauchement à fusionner."}
        </p>
      </Section>

      <div className="lg-barre">
        <div className="lg-filtres" style={{ margin: 0 }}>
          <button type="button" data-active={vue === "actuelles" ? "true" : "false"} onClick={() => setVue("actuelles")}>
            En cours et à venir
          </button>
          <button type="button" data-active={vue === "toutes" ? "true" : "false"} onClick={() => setVue("toutes")}>
            Toutes
          </button>
        </div>
        <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={() => setForm(VIDE(t))}>
          ＋ Période de présence
        </button>
      </div>
      {msg ? <p className={msg.ok ? "lg-ok" : "lg-erreur"}>{msg.t}</p> : null}
      <p className="lg-info">
        Joueurs hébergés : les dates des lettres font foi. Coachs internationaux : billets validés, ajustables. Personnes non hébergées : ajoutez une période ici.
      </p>
      {liste.length === 0 ? <p className="lg-vide">Aucune période.</p> : null}
      <div className="lg-liste">
        {liste.map((p) => (
          <button key={p.id} type="button" className="lg-row lg-row-btn" onClick={() => editer(p)}>
            <Avatar nom={p.nom} photoUrl={p.photoUrl} type={p.type} />
            <div className="lg-row-main">
              <strong>{p.nom}</strong>
              <span>
                {p.type === "joueur" ? "Joueur" : p.fonction ?? "Staff"} · {logDateCourte(p.dateArrivee)} → {p.dateDepart ? logDateCourte(p.dateDepart) : "sans date de fin"}
              </span>
            </div>
            <div className="lg-row-side">
              <SourceChip source={p.source} />
            </div>
          </button>
        ))}
      </div>

      {form ? (
        <Feuille
          titre={form.id ? "Période de présence" : "Nouvelle période de présence"}
          sousTitre="Pour une personne non hébergée, ou pour ajuster la période d'un coach issue de son billet."
          onClose={() => setForm(null)}
          pied={
            <div className="lg-pied-actions lg-wrap">
              {form.id ? (
                <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" style={{ color: ROUGE }} onClick={() => void supprimer(form.id!)}>
                  Supprimer
                </button>
              ) : null}
              <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setForm(null)}>
                Annuler
              </button>
              <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={() => void enregistrer()} disabled={pending}>
                Enregistrer
              </button>
            </div>
          }
        >
          {msg && !msg.ok ? <p className="lg-erreur">{msg.t}</p> : null}
          <div className="lg-seg">
            {(["staff", "joueur"] as const).map((ty) => (
              <button key={ty} type="button" data-active={form.type === ty ? "true" : "false"} onClick={() => setForm({ ...form, type: ty, personneKey: "", fonction: ty === "staff" ? "Coach" : "" })}>
                {ty === "staff" ? "Coach / staff" : "Joueur"}
              </button>
            ))}
          </div>
          <Champ label="Personne">
            <select className="v3-input" value={form.personneKey || (form.nomLibre ? "__libre" : "")} onChange={(e) => setForm({ ...form, personneKey: e.target.value === "__libre" ? "" : e.target.value, nomLibre: e.target.value === "__libre" ? form.nomLibre || " " : "" })}>
              <option value="">— Choisir —</option>
              {load.personnes
                .filter((p) => p.type === form.type)
                .map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.nom}
                  </option>
                ))}
              <option value="__libre">Autre (nom libre)</option>
            </select>
          </Champ>
          {!form.personneKey && form.nomLibre ? (
            <Champ label="Nom et prénom">
              <input className="v3-input" value={form.nomLibre.trimStart()} onChange={(e) => setForm({ ...form, nomLibre: e.target.value })} />
            </Champ>
          ) : null}
          <div className="lg-grille-3">
            <Champ label="Arrivée">
              <input type="date" className="v3-input" value={form.dateArrivee} onChange={(e) => setForm({ ...form, dateArrivee: e.target.value })} />
            </Champ>
            <Champ label="Départ" aide="Vide = sans date de fin">
              <input type="date" className="v3-input" value={form.dateDepart} min={form.dateArrivee} onChange={(e) => setForm({ ...form, dateDepart: e.target.value })} />
            </Champ>
            {form.type === "staff" ? (
              <Champ label="Fonction">
                <input className="v3-input" value={form.fonction} onChange={(e) => setForm({ ...form, fonction: e.target.value })} />
              </Champ>
            ) : null}
          </div>
          <Champ label="Note">
            <input className="v3-input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </Champ>
          <p className="lg-muted" style={{ color: MUTED }}>
            Une période issue d'un billet devient « manuelle » une fois ajustée : elle n'est plus recalculée.
          </p>
        </Feuille>
      ) : null}
    </div>
  );
}
