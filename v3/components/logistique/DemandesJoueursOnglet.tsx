"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { DemandeLog } from "@/v3/lib/joueur-logistique.server";
import {
  appliquerDemandeSejourAction,
  ajouterALettreAction,
  confirmerHebergementAction,
  marquerDemandeFinaliseeAction,
  traiterDemandeAction,
} from "@/v3/lib/joueur-logistique-actions";
import { billetResume, DEMANDE_STATUT_LABELS, DEMANDE_TYPE_EMOJI, DEMANDE_TYPE_LABELS, jrDate, jrHeure, nuitsEntre, type DemandeStatut, type DemandeType } from "@/v3/lib/joueur-types";
import type { LogLoad } from "@/v3/lib/logistique-types";
import { Champ, Feuille, Kpi, Section } from "./ui";

type Filtre = "tous" | "attente" | "cours" | "a_confirmer" | "acces" | "final";

export function DemandesJoueursOnglet({ load, demandes, erreur }: { load: LogLoad; demandes: DemandeLog[]; erreur: string | null }) {
  const router = useRouter();
  const [filtre, setFiltre] = useState<Filtre>("tous");
  const [q, setQ] = useState("");
  const [type, setType] = useState<DemandeType | "">("");
  const [statut, setStatut] = useState<DemandeStatut | "">("");
  const [du, setDu] = useState("");
  const [au, setAu] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [lot, setLot] = useState(false);

  const compte = useMemo(() => {
    const attente = demandes.filter((d) => d.statut === "en_attente").length;
    const cours = demandes.filter((d) => d.statut === "en_cours" || d.statut === "info_requise").length;
    const aConfirmer = demandes.filter((d) => d.type === "hebergement" && d.statut === "validee").length;
    const acces = demandes.filter((d) => d.type === "hebergement" && d.statut === "validee" && d.ligneStatutLettre && ["validee", "envoyee", "confirmee"].includes(d.ligneStatutLettre)).length;
    const final = demandes.filter((d) => ["confirmee", "refusee", "annulee"].includes(d.statut)).length;
    return { attente, cours, aConfirmer, acces, final };
  }, [demandes]);

  const liste = demandes.filter((d) => {
    if (filtre === "attente" && d.statut !== "en_attente") return false;
    if (filtre === "cours" && !(d.statut === "en_cours" || d.statut === "info_requise")) return false;
    if (filtre === "a_confirmer" && !(d.type === "hebergement" && d.statut === "validee")) return false;
    if (filtre === "acces" && !(d.type === "hebergement" && d.statut === "validee" && d.ligneStatutLettre && ["validee", "envoyee", "confirmee"].includes(d.ligneStatutLettre))) return false;
    if (filtre === "final" && !["confirmee", "refusee", "annulee"].includes(d.statut)) return false;
    if (q && !d.joueurNom.toLowerCase().includes(q.toLowerCase())) return false;
    if (type && d.type !== type) return false;
    if (statut && d.statut !== statut) return false;
    if (du && d.createdAt.slice(0, 10) < du) return false;
    if (au && d.createdAt.slice(0, 10) > au) return false;
    return true;
  });

  const selectionnables = liste.filter((d) => d.type === "hebergement" && d.statut === "validee" && !d.lettreLigneId);
  const demandeOuverte = demandes.find((d) => d.id === ouverte) ?? null;

  if (erreur) return <p className="lg-erreur">{erreur}</p>;

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div className="lg-kpis">
        <Kpi label="En attente" valeur={compte.attente} ton={compte.attente ? "or" : undefined} onClick={() => setFiltre("attente")} />
        <Kpi label="En cours" valeur={compte.cours} ton="bleu" onClick={() => setFiltre("cours")} />
        <Kpi label="Hébergements à confirmer" valeur={compte.aConfirmer} ton={compte.aConfirmer ? "or" : undefined} onClick={() => setFiltre("a_confirmer")} />
        <Kpi label="Chambres / codes à saisir" valeur={compte.acces} ton={compte.acces ? "rouge" : undefined} onClick={() => setFiltre("acces")} />
        <Kpi label="Billets à acheter" valeur={demandes.filter((d) => d.type === "billet" && d.statut === "validee").length} ton="or" onClick={() => { setType("billet"); setStatut("validee"); setFiltre("tous"); }} />
        <Kpi label="Finalisées" valeur={compte.final} ton="vert" onClick={() => setFiltre("final")} />
      </div>

      <Section
        titre={`Demandes des joueurs (${liste.length})`}
        action={
          <div style={{ display: "flex", gap: 6 }}>
            {filtre !== "tous" ? <button type="button" className="v3-btn v3-btn-ghost" onClick={() => setFiltre("tous")}>Tout afficher</button> : null}
            <button type="button" className="v3-btn v3-btn-primary" disabled={!sel.size} onClick={() => setLot(true)}>
              ✉️ Ajouter à une lettre ({sel.size})
            </button>
          </div>
        }
        vide="Aucune demande."
      >
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
          <input placeholder="Joueur…" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 130 }} />
          <select value={type} onChange={(e) => setType(e.target.value as DemandeType | "")}>
            <option value="">Tous types</option>
            {(Object.keys(DEMANDE_TYPE_LABELS) as DemandeType[]).map((t) => <option key={t} value={t}>{DEMANDE_TYPE_LABELS[t]}</option>)}
          </select>
          <select value={statut} onChange={(e) => setStatut(e.target.value as DemandeStatut | "")}>
            <option value="">Tous statuts</option>
            {(Object.keys(DEMANDE_STATUT_LABELS) as DemandeStatut[]).map((s) => <option key={s} value={s}>{DEMANDE_STATUT_LABELS[s]}</option>)}
          </select>
          <input type="date" value={du} onChange={(e) => setDu(e.target.value)} aria-label="Du" />
          <input type="date" value={au} onChange={(e) => setAu(e.target.value)} aria-label="Au" />
        </div>
        {liste.map((d) => (
          <div key={d.id} className="lg-ligne" style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 0", borderTop: "1px solid #eef2ef" }}>
            <input
              type="checkbox"
              disabled={!selectionnables.includes(d)}
              checked={sel.has(d.id)}
              onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(d.id); else n.delete(d.id); return n; })}
              aria-label="Sélectionner"
            />
            <button type="button" onClick={() => setOuverte(d.id)} style={{ all: "unset", cursor: "pointer", flex: 1, minWidth: 0 }}>
              <b>{d.joueurNom || "Joueur"}</b> {d.details?.urgent ? <span className="lg-chip" style={{ background: "#fde8e8", color: "#c1272d" }}>⏱️ Urgent &lt; 48 h</span> : null} {d.joueurCategorie ? <span style={{ color: "#5b6b7a" }}>· {d.joueurCategorie}</span> : null}
              <div style={{ fontSize: ".82rem", color: "#5b6b7a" }}>
                {DEMANDE_TYPE_EMOJI[d.type]} {DEMANDE_TYPE_LABELS[d.type]}
                {d.type === "billet" ? ` · ${billetResume(d.details)}` : ""}
                {d.dateArrivee ? ` · ${jrDate(d.dateArrivee)} → ${jrDate(d.dateDepart)} (${d.nuitees ?? nuitsEntre(d.dateArrivee, d.dateDepart ?? "")} n.)` : ""}
                {` · reçue le ${jrDate(d.createdAt)}`}
              </div>
            </button>
            <span className="lg-chip" style={{ background: "#eef2ef" }}>{DEMANDE_STATUT_LABELS[d.statut]}</span>
          </div>
        ))}
      </Section>

      {demandeOuverte ? <DetailDemande d={demandeOuverte} onClose={() => setOuverte(null)} onChanged={() => router.refresh()} /> : null}
      {lot ? (
        <LotLettre
          ids={[...sel]}
          load={load}
          onClose={() => setLot(false)}
          onDone={() => {
            setLot(false);
            setSel(new Set());
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}

function DetailDemande({ d, onClose, onChanged }: { d: DemandeLog; onClose: () => void; onChanged: () => void }) {
  const [commentaire, setCommentaire] = useState("");
  const [acces, setAcces] = useState({ etablissement: d.acces?.etablissement ?? "", chambre: d.acces?.chambre ?? "", code: d.acces?.code ?? "", consignes: d.acces?.consignes ?? "" });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();
  const run = (f: () => Promise<{ ok: boolean; error: string | null; info?: string | null }>) =>
    start(async () => {
      const r = await f();
      setMsg({ ok: r.ok, t: r.ok ? r.info ?? "Enregistré." : r.error ?? "Erreur" });
      if (r.ok) onChanged();
    });
  const ouverte = ["en_attente", "en_cours", "info_requise"].includes(d.statut);
  const lettreOk = d.ligneStatutLettre && ["validee", "envoyee", "confirmee"].includes(d.ligneStatutLettre);

  return (
    <Feuille titre={`${DEMANDE_TYPE_LABELS[d.type]} · ${d.joueurNom}`} sousTitre={DEMANDE_STATUT_LABELS[d.statut]} onClose={onClose} large>
      <div style={{ display: "grid", gap: 10 }}>
        {d.dateArrivee ? <p>{jrDate(d.dateArrivee)} → {jrDate(d.dateDepart)} · {d.nuitees ?? 0} nuit(s)</p> : null}
        {d.type === "billet" ? <p className="v3-muted">Soumis à l'accord de la DTN.</p> : null}
        {d.type === "billet" ? <p>{billetResume(d.details)}{d.details?.evenement ? ` · ${String(d.details.evenement)}` : ""}{d.details?.bagages ? ` · bagages : ${String(d.details.bagages)}` : ""}</p> : null}
        {d.motif ? <p>Motif : {d.motif}</p> : null}
        {d.observations ? <p>Observations : {d.observations}</p> : null}
        {d.type === "profil" && d.details?.valeur ? <p>Modification demandée : {String(d.details.valeur)}</p> : null}
        {d.ligneLettreRef ? <p>Lettre : {d.ligneLettreRef} ({d.ligneStatutLettre})</p> : null}

        {d.messages.length ? (
          <div>
            <b>Échanges</b>
            {d.messages.map((m) => <p key={m.id} style={{ margin: "4px 0" }}><b>{m.auteur === "logistique" ? "Vous" : "Joueur"}</b> · {jrHeure(m.createdAt)} — {m.texte}</p>)}
          </div>
        ) : null}

        {ouverte || d.statut === "validee" ? (
          <Champ label="Commentaire visible par le joueur" aide="Obligatoire pour un refus ou une demande de précisions.">
            <textarea rows={2} value={commentaire} onChange={(e) => setCommentaire(e.target.value)} />
          </Champ>
        ) : null}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {d.statut === "en_attente" ? <button type="button" className="v3-btn" disabled={pending} onClick={() => run(() => traiterDemandeAction(d.id, "en_cours", commentaire))}>Prendre en charge</button> : null}
          {ouverte ? <button type="button" className="v3-btn v3-btn-primary" disabled={pending} onClick={() => run(() => traiterDemandeAction(d.id, "validee", commentaire))}>✓ Valider</button> : null}
          {ouverte ? <button type="button" className="v3-btn" disabled={pending} onClick={() => run(() => traiterDemandeAction(d.id, "info_requise", commentaire))}>Demander des précisions</button> : null}
          {ouverte || d.statut === "validee" ? <button type="button" className="v3-btn v3-btn-ghost" disabled={pending} onClick={() => run(() => traiterDemandeAction(d.id, "refusee", commentaire))}>Refuser</button> : null}
          {d.statut === "validee" && (d.type === "prolongation" || d.type === "annulation_heb") ? <button type="button" className="v3-btn v3-btn-primary" disabled={pending} onClick={() => run(() => appliquerDemandeSejourAction(d.id))}>Appliquer au séjour</button> : null}
          {d.statut === "validee" && (d.type === "profil" || d.type === "modification_heb" || d.type === "billet") ? <button type="button" className="v3-btn v3-btn-primary" disabled={pending} onClick={() => run(() => marquerDemandeFinaliseeAction(d.id))}>{d.type === "billet" ? "Billet pris en charge" : "Marquer comme traitée"}</button> : null}
        </div>

        {d.type === "hebergement" && (d.statut === "validee" || d.statut === "confirmee") ? (
          <div style={{ borderTop: "1px solid #e4e9e4", paddingTop: 10, display: "grid", gap: 8 }}>
            <b>Chambre et code d'accès</b>
            {!d.lettreLigneId ? <p className="lg-vide">Ajoutez d'abord cette demande à une lettre d'hébergement (sélection dans la liste), puis validez la lettre.</p> : !lettreOk ? <p className="lg-vide">Validez la lettre {d.ligneLettreRef} pour pouvoir confirmer la chambre.</p> : null}
            <Champ label="Établissement"><input value={acces.etablissement} onChange={(e) => setAcces({ ...acces, etablissement: e.target.value })} /></Champ>
            <Champ label="Chambre"><input value={acces.chambre} onChange={(e) => setAcces({ ...acces, chambre: e.target.value })} /></Champ>
            <Champ label="Code d'accès (réel, fourni par l'établissement)" aide="Jamais généré par l'application. Visible uniquement par le joueur et vous."><input value={acces.code} onChange={(e) => setAcces({ ...acces, code: e.target.value })} autoComplete="off" /></Champ>
            <Champ label="Consignes"><textarea rows={2} value={acces.consignes} onChange={(e) => setAcces({ ...acces, consignes: e.target.value })} /></Champ>
            <button type="button" className="v3-btn v3-btn-primary" disabled={pending || !lettreOk} onClick={() => run(() => confirmerHebergementAction(d.id, acces))}>
              {d.statut === "confirmee" ? "Mettre à jour l'accès" : "Confirmer la réservation et envoyer au joueur"}
            </button>
          </div>
        ) : null}

        <div>
          <b>Historique</b>
          {d.historique.map((h) => <p key={h.id} style={{ margin: "2px 0", fontSize: ".82rem", color: "#5b6b7a" }}>{jrHeure(h.at)} · {h.par ?? "joueur"} · {h.nouveau ? DEMANDE_STATUT_LABELS[h.nouveau as DemandeStatut] ?? h.nouveau : ""}{h.detail ? ` — ${h.detail}` : ""}</p>)}
        </div>
        {msg ? <p className={msg.ok ? "lg-ok" : "lg-erreur"}>{msg.t}</p> : null}
      </div>
    </Feuille>
  );
}

function LotLettre({ ids, load, onClose, onDone }: { ids: string[]; load: LogLoad; onClose: () => void; onDone: () => void }) {
  const brouillons = load.lettres.filter((l) => l.statut === "brouillon");
  const [lettreId, setLettreId] = useState("");
  const [etab, setEtab] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Feuille titre={`Ajouter ${ids.length} demande(s) à une lettre`} sousTitre="Rien n'est enregistré dans l'Hébergement tant que la lettre n'est pas validée." onClose={onClose}>
      <div style={{ display: "grid", gap: 10 }}>
        <Champ label="Lettre">
          <select value={lettreId} onChange={(e) => setLettreId(e.target.value)}>
            <option value="">Nouvelle lettre (brouillon)</option>
            {brouillons.map((l) => <option key={l.id} value={l.id}>{l.reference}</option>)}
          </select>
        </Champ>
        {!lettreId ? (
          <Champ label="Établissement">
            <select value={etab} onChange={(e) => setEtab(e.target.value)}>
              <option value="">—</option>
              {load.etablissements.filter((e) => e.actif).map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}
            </select>
          </Champ>
        ) : null}
        {err ? <p className="lg-erreur">{err}</p> : null}
        <button
          type="button"
          className="v3-btn v3-btn-primary"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await ajouterALettreAction(ids, lettreId || null, etab || null);
              if (r.ok) onDone();
              else setErr(r.error);
            })
          }
        >
          Ajouter
        </button>
      </div>
    </Feuille>
  );
}
