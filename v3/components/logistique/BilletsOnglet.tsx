"use client";

import { useEffect, useRef, useState } from "react";
import { releverBilletsZalaghAction, saveBilletsAction, supprimerBilletAction, type LogBilletInput } from "@/v3/lib/logistique-actions";
import { logAnalyserEmailBillet, logCompleterSegmentAmadeus, logDossierZalagh, logExtraireInfosBillet, logPassagerCible, logRapprocherPersonne } from "@/v3/lib/logistique-billets";
import { logDate, type LogBillet, type LogPersonne } from "@/v3/lib/logistique-types";
import type { LogCtx } from "./LogistiqueView";
import { Champ, Feuille, MUTED, ROUGE, Section, VERT } from "./ui";

type BilletEdit = LogBilletInput & { cle: string; confiance?: number };

const vide = (): BilletEdit => ({
  cle: `b${Math.random().toString(36).slice(2)}`,
  id: null,
  beneficiaireType: "staff",
  personneKey: "",
  nomLibre: "",
  nomPassager: "",
  sens: "aller",
  dateVol: "",
  heureDepart: "",
  heureArrivee: "",
  numeroVol: "",
  compagnie: "",
  origine: "",
  destination: "CMN",
  pnr: "",
  source: "manuel",
  emailSujet: "",
  notes: "",
  utiliserPourPresence: true,
  statut: "a_valider",
  prixTtc: "",
  prixParPersonne: false,
  numeroBillet: "",
  billetEmis: false,
  paiementStatut: "a_payer",
  payeLe: "",
  montantPaye: "",
});

const mad = (n: number | null | undefined, devise?: string | null) =>
  n == null ? "—" : `${n.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} ${!devise || devise === "MAD" ? "dhs" : devise}`;

const PAIEMENT: Record<LogBillet["paiementStatut"], { l: string; bg: string; c: string }> = {
  a_payer: { l: "À payer", bg: "#fee2e2", c: ROUGE },
  partiel: { l: "Payé en partie", bg: "#fef3c7", c: "#b45309" },
  paye: { l: "Payé", bg: "#dcfce7", c: VERT },
};

function depuisBillet(b: LogBillet): BilletEdit {
  return {
    cle: b.id,
    id: b.id,
    beneficiaireType: b.beneficiaireType,
    personneKey: b.joueurId ? `j:${b.joueurId}` : b.entraineurId ? `e:${b.entraineurId}` : "",
    nomLibre: b.nomLibre ?? "",
    nomPassager: b.nomPassager ?? "",
    sens: b.sens,
    dateVol: b.dateVol ?? "",
    heureDepart: b.heureDepart ?? "",
    heureArrivee: b.heureArrivee ?? "",
    numeroVol: b.numeroVol ?? "",
    compagnie: b.compagnie ?? "",
    origine: b.origine ?? "",
    destination: b.destination ?? "",
    pnr: b.pnr ?? "",
    source: b.source,
    emailSujet: b.emailSujet ?? "",
    notes: b.notes ?? "",
    utiliserPourPresence: b.utiliserPourPresence,
    statut: b.statut,
    prixTtc: b.prixTtc == null ? "" : String(b.prixTtc),
    prixParPersonne: b.prixParPersonne,
    numeroBillet: b.numeroBillet ?? "",
    billetEmis: b.billetEmis,
    paiementStatut: b.paiementStatut,
    payeLe: b.payeLe ?? "",
    montantPaye: b.montantPaye == null ? "" : String(b.montantPaye),
  };
}

function BilletForm({ b, personnes, onChange, onRemove }: { b: BilletEdit; personnes: LogPersonne[]; onChange: (p: Partial<BilletEdit>) => void; onRemove?: () => void }) {
  const opts = personnes.filter((p) => p.type === b.beneficiaireType);
  return (
    <div className="lg-ligne">
      <div className="lg-ligne-head">
        <strong className="lg-ligne-nom">
          {b.numeroVol || "Vol"} · {b.origine || "?"} → {b.destination || "?"}
        </strong>
        {typeof b.confiance === "number" ? (
          <span className="lg-chip" style={{ background: b.confiance > 0.7 ? "#dcfce7" : "#fef3c7", color: b.confiance > 0.7 ? VERT : "#b45309" }}>
            Lecture {Math.round(b.confiance * 100)} %
          </span>
        ) : null}
        {onRemove ? (
          <button type="button" className="lg-mini" onClick={onRemove} aria-label="Retirer">
            ✕
          </button>
        ) : null}
      </div>
      {b.nomPassager ? <p className="lg-muted" style={{ margin: 0 }}>Nom lu sur le billet : {b.nomPassager}</p> : null}
      <div className="lg-grille-3">
        <Champ label="Type">
          <select className="v3-input" value={b.beneficiaireType} onChange={(e) => onChange({ beneficiaireType: e.target.value as BilletEdit["beneficiaireType"], personneKey: "" })}>
            <option value="staff">Coach / staff</option>
            <option value="joueur">Joueur</option>
          </select>
        </Champ>
        <Champ label="Personne">
          <select className="v3-input" value={b.personneKey || (b.nomLibre ? "__libre" : "")} onChange={(e) => (e.target.value === "__libre" ? onChange({ personneKey: "", nomLibre: b.nomLibre || b.nomPassager || " " }) : onChange({ personneKey: e.target.value, nomLibre: "" }))}>
            <option value="">— À rattacher —</option>
            {opts.map((p) => (
              <option key={p.key} value={p.key}>
                {p.nom}
              </option>
            ))}
            <option value="__libre">Autre (nom libre)</option>
          </select>
        </Champ>
        {!b.personneKey && b.nomLibre ? (
          <Champ label="Nom">
            <input className="v3-input" value={b.nomLibre.trimStart()} onChange={(e) => onChange({ nomLibre: e.target.value })} />
          </Champ>
        ) : (
          <Champ label="Sens">
            <select className="v3-input" value={b.sens} onChange={(e) => onChange({ sens: e.target.value as BilletEdit["sens"] })}>
              <option value="aller">Aller (arrivée au Maroc)</option>
              <option value="retour">Retour (départ du Maroc)</option>
              <option value="autre">Autre</option>
            </select>
          </Champ>
        )}
        <Champ label="Date du vol">
          <input type="date" className="v3-input" value={b.dateVol} onChange={(e) => onChange({ dateVol: e.target.value })} />
        </Champ>
        <Champ label="N° de vol">
          <input className="v3-input" value={b.numeroVol} onChange={(e) => onChange({ numeroVol: e.target.value })} />
        </Champ>
        <Champ label="Compagnie">
          <input className="v3-input" value={b.compagnie} onChange={(e) => onChange({ compagnie: e.target.value })} />
        </Champ>
        <Champ label="Départ (IATA)">
          <input className="v3-input" maxLength={3} value={b.origine} onChange={(e) => onChange({ origine: e.target.value.toUpperCase() })} />
        </Champ>
        <Champ label="Arrivée (IATA)">
          <input className="v3-input" maxLength={3} value={b.destination} onChange={(e) => onChange({ destination: e.target.value.toUpperCase() })} />
        </Champ>
        <Champ label="Heure départ">
          <input type="time" className="v3-input" value={b.heureDepart} onChange={(e) => onChange({ heureDepart: e.target.value })} />
        </Champ>
        <Champ label="Heure arrivée">
          <input type="time" className="v3-input" value={b.heureArrivee} onChange={(e) => onChange({ heureArrivee: e.target.value })} />
        </Champ>
        <Champ label="Réf. dossier (PNR)">
          <input className="v3-input" value={b.pnr} onChange={(e) => onChange({ pnr: e.target.value })} />
        </Champ>
        {!b.personneKey && b.nomLibre ? (
          <Champ label="Sens">
            <select className="v3-input" value={b.sens} onChange={(e) => onChange({ sens: e.target.value as BilletEdit["sens"] })}>
              <option value="aller">Aller (arrivée au Maroc)</option>
              <option value="retour">Retour (départ du Maroc)</option>
              <option value="autre">Autre</option>
            </select>
          </Champ>
        ) : null}
      </div>
      <p className="lg-section-titre" style={{ margin: "8px 0 0" }}>Prix et paiement (administrateur)</p>
      <div className="lg-grille-3">
        <Champ label={b.prixParPersonne ? "Prix TTC par personne (dhs)" : "Prix TTC du dossier (dhs)"}>
          <input className="v3-input" inputMode="decimal" value={b.prixTtc} onChange={(e) => onChange({ prixTtc: e.target.value })} />
        </Champ>
        <Champ label="N° de billet">
          <input className="v3-input" value={b.numeroBillet} onChange={(e) => onChange({ numeroBillet: e.target.value })} />
        </Champ>
        <Champ label="Billet">
          <select className="v3-input" value={b.billetEmis ? "emis" : "resa"} onChange={(e) => onChange({ billetEmis: e.target.value === "emis" })}>
            <option value="emis">Billet émis (confirmé)</option>
            <option value="resa">Réservation seulement</option>
          </select>
        </Champ>
        <Champ label="Paiement">
          <select className="v3-input" value={b.paiementStatut} onChange={(e) => onChange({ paiementStatut: e.target.value as BilletEdit["paiementStatut"], ...(e.target.value === "paye" && !b.payeLe ? { payeLe: new Date().toISOString().slice(0, 10) } : {}) })}>
            <option value="a_payer">À payer</option>
            <option value="partiel">Payé en partie</option>
            <option value="paye">Payé</option>
          </select>
        </Champ>
        <Champ label="Date de paiement">
          <input type="date" className="v3-input" value={b.payeLe} onChange={(e) => onChange({ payeLe: e.target.value })} />
        </Champ>
        <Champ label="Montant payé (dhs)">
          <input className="v3-input" inputMode="decimal" value={b.montantPaye} onChange={(e) => onChange({ montantPaye: e.target.value })} />
        </Champ>
      </div>
      <label className="lg-case">
        <input type="checkbox" checked={b.utiliserPourPresence} onChange={(e) => onChange({ utiliserPourPresence: e.target.checked })} />
        <span>
          Utiliser pour la période de présence <span style={{ color: MUTED }}>(coachs internationaux : aller → retour ; jamais pour un joueur hébergé)</span>
        </span>
      </label>
    </div>
  );
}

export function BilletsOnglet({ load, rafraichir }: LogCtx) {
  const [texte, setTexte] = useState("");
  const [lus, setLus] = useState<BilletEdit[] | null>(null);
  const [edition, setEdition] = useState<BilletEdit | null>(null);
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [filtre, setFiltre] = useState<"a_valider" | "valide" | "rejete" | "tous">("a_valider");
  const auto = useRef(false);

  // Relève automatique à l'ouverture de l'onglet (au plus une fois toutes les 10 minutes sur cet appareil).
  useEffect(() => {
    if (auto.current || !load.messagerie.connectee) return;
    auto.current = true;
    let dernier = 0;
    try {
      dernier = Number(window.localStorage.getItem("lg_releve_zalagh") ?? 0);
    } catch {
      /* stockage indisponible */
    }
    if (Date.now() - dernier < 10 * 60 * 1000) return;
    try {
      window.localStorage.setItem("lg_releve_zalagh", String(Date.now()));
    } catch {
      /* ignoré */
    }
    setPending(true);
    void releverBilletsZalaghAction().then((r) => {
      setPending(false);
      if (r.ok) {
        const n = /^(\d+) billet\(s\) proposé\(s\)[^,]*, (\d+) complété/.exec(r.info ?? "");
        if (n && (Number(n[1]) > 0 || Number(n[2]) > 0)) {
          setMsg({ ok: true, t: `Relève automatique : ${r.info}` });
          rafraichir();
        }
      }
    });
  }, [load.messagerie.connectee, rafraichir]);

  function analyser() {
    setMsg(null);
    const segments = logAnalyserEmailBillet(texte);
    if (!segments.length) {
      setMsg({ ok: false, t: "Aucun vol reconnu. Vérifiez le texte collé ou saisissez le billet manuellement." });
      setLus(null);
      return;
    }
    const sujet = texte.split("\n").find((l) => /^(objet|subject)\s*:/i.test(l))?.replace(/^(objet|subject)\s*:\s*/i, "") ?? "";
    const infos = logExtraireInfosBillet(texte);
    const cible = logPassagerCible(sujet, infos);
    const dossier = logDossierZalagh(texte);
    const vus = new Set<string>();
    const complets = segments
      .filter((s) => {
        const k = `${s.numeroVol}|${s.dateVol}`;
        if (vus.has(k)) return false;
        vus.add(k);
        return true;
      })
      .map((s) => logCompleterSegmentAmadeus(texte, { ...s, nomPassager: cible || s.nomPassager, pnr: s.pnr || dossier }));
    setLus(
      complets.map((s, i) => {
        const billetsCie = infos.billets.filter((x) => x.compagnie === s.numeroVol.slice(0, 2));
        const p = logRapprocherPersonne(s.nomPassager, load.personnes);
        return {
          ...vide(),
          beneficiaireType: p?.type ?? "staff",
          personneKey: p?.key ?? "",
          nomPassager: s.nomPassager,
          sens: s.sens,
          dateVol: s.dateVol,
          heureDepart: s.heureDepart,
          heureArrivee: s.heureArrivee,
          numeroVol: s.numeroVol,
          compagnie: s.compagnie,
          origine: s.origine,
          destination: s.destination,
          pnr: s.pnr,
          source: "email" as const,
          emailSujet: sujet,
          utiliserPourPresence: (p?.type ?? "staff") === "staff",
          prixTtc: i === 0 && infos.prixTtc != null ? String(infos.prixTtc) : "",
          prixParPersonne: infos.prixParPersonne,
          numeroBillet: billetsCie.map((x) => x.numero).join(" ; "),
          billetEmis: billetsCie.length > 0,
          confiance: s.confiance,
          extrait: s,
        };
      })
    );
  }

  async function enregistrer(liste: BilletEdit[], statut?: BilletEdit["statut"]) {
    setPending(true);
    setMsg(null);
    const r = await saveBilletsAction(liste.map(({ cle: _c, confiance: _f, ...b }) => ({ ...b, statut: statut ?? b.statut })));
    setPending(false);
    setMsg(r.ok ? { ok: true, t: statut === "valide" ? "Billet(s) validé(s) — présences mises à jour." : "Enregistré." } : { ok: false, t: r.error ?? "Erreur." });
    if (r.ok) {
      setLus(null);
      setTexte("");
      setEdition(null);
      rafraichir();
    }
  }

  async function supprimer(id: string) {
    if (!window.confirm("Supprimer ce billet ?")) return;
    const r = await supprimerBilletAction(id);
    setMsg(r.ok ? { ok: true, t: "Billet supprimé." } : { ok: false, t: r.error ?? "Erreur." });
    if (r.ok) {
      setEdition(null);
      rafraichir();
    }
  }

  const liste = load.billets.filter((b) => filtre === "tous" || b.statut === filtre);
  const actifs = load.billets.filter((b) => b.statut !== "rejete" && b.prixTtc != null);
  const totalDu = actifs.reduce((t, b) => t + (b.prixTtc ?? 0), 0);
  const totalPaye = actifs.reduce((t, b) => t + (b.paiementStatut === "paye" ? (b.montantPaye ?? b.prixTtc ?? 0) : b.paiementStatut === "partiel" ? (b.montantPaye ?? 0) : 0), 0);
  const nbAPayer = actifs.filter((b) => b.paiementStatut !== "paye").length;
  return (
    <div className="lg-stack">
      <section className="lg-section lg-connexion">
        <div>
          <p className="lg-section-titre">Boîte Zalagh Voyages</p>
          <p className="lg-muted" style={{ margin: 0 }}>
            {load.messagerie.connectee ? (
              <>Lecture seule de s.abderrazzaq@frmt.ma. {load.messagerie.note}</>
            ) : load.messagerie.oauthPret ? (
              <>Google Workspace prêt. Autorisez la lecture des e-mails Zalagh Voyages. Rien n'est envoyé, déplacé ou supprimé.</>
            ) : (
              <>
                La boîte est sur Google, mais les identifiants OAuth ne sont pas encore sur le serveur. Le collage d'e-mail reste disponible.
              </>
            )}
          </p>
        </div>
        <div className="lg-ligne-actions">
          {load.messagerie.connectee ? (
            <button
              type="button"
              className="v3-btn v3-btn-primary v3-btn-compact"
              disabled={pending}
              onClick={() => {
                setPending(true);
                setMsg(null);
                void releverBilletsZalaghAction().then((r) => {
                  setPending(false);
                  setMsg(r.ok ? { ok: true, t: r.info ?? "Relève terminée." } : { ok: false, t: r.error ?? "Erreur." });
                  if (r.ok) rafraichir();
                });
              }}
            >
              Relever les billets Zalagh
            </button>
          ) : (
            <a className="v3-btn v3-btn-primary v3-btn-compact" href="/auth/gmail/start" aria-disabled={!load.messagerie.oauthPret} style={load.messagerie.oauthPret ? undefined : { pointerEvents: "none", opacity: 0.55 }}>
              Connecter s.abderrazzaq@frmt.ma
            </a>
          )}
        </div>
      </section>

      <Section titre="Lire un e-billet (copier-coller)">
        <textarea
          className="v3-input"
          rows={6}
          placeholder={"Collez ici le contenu de l'e-mail de confirmation ou du billet (texte).\nEx. : Passager : DOE/JOHN MR — AT 571 CDG 10:05 CMN 12:15 — 18 DEC 2026 — PNR K7Q2LP"}
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
        />
        <div className="lg-ligne-actions">
          <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setEdition(vide())}>
            Saisie manuelle
          </button>
          <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={analyser} disabled={!texte.trim()}>
            Extraire les vols
          </button>
        </div>
        {msg ? <p className={msg.ok ? "lg-ok" : "lg-erreur"}>{msg.t}</p> : null}
        {lus ? (
          <div className="lg-stack">
            <p className="lg-info">Vérifiez et corrigez les informations extraites, puis enregistrez-les à valider ou validez-les directement.</p>
            {lus.map((b) => (
              <BilletForm key={b.cle} b={b} personnes={load.personnes} onChange={(p) => setLus((ls) => ls!.map((x) => (x.cle === b.cle ? { ...x, ...p } : x)))} onRemove={() => setLus((ls) => ls!.filter((x) => x.cle !== b.cle))} />
            ))}
            <div className="lg-ligne-actions">
              <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => void enregistrer(lus, "a_valider")} disabled={pending || !lus.length}>
                Enregistrer à valider
              </button>
              <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={() => void enregistrer(lus, "valide")} disabled={pending || !lus.length}>
                Valider
              </button>
            </div>
          </div>
        ) : null}
      </Section>

      {actifs.length ? (
        <section className="lg-section">
          <p className="lg-section-titre">Suivi des paiements Zalagh Voyages</p>
          <p className="lg-muted" style={{ margin: 0 }}>
            {mad(totalDu)} facturés · <strong style={{ color: VERT }}>{mad(totalPaye)}</strong> payés · <strong style={{ color: nbAPayer ? ROUGE : VERT }}>{mad(Math.max(0, totalDu - totalPaye))}</strong> restant ({nbAPayer} billet{nbAPayer > 1 ? "s" : ""} à régler). Prix lus sur les e-mails de l'agence ; visible uniquement par l'administrateur.
          </p>
        </section>
      ) : null}

      <div className="lg-filtres">
        {(
          [
            ["a_valider", "À valider"],
            ["valide", "Validés"],
            ["rejete", "Rejetés"],
            ["tous", "Tous"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" data-active={filtre === k ? "true" : "false"} onClick={() => setFiltre(k)}>
            {l} ({k === "tous" ? load.billets.length : load.billets.filter((b) => b.statut === k).length})
          </button>
        ))}
      </div>
      {liste.length === 0 ? <p className="lg-vide">Aucun billet.</p> : null}
      <div className="lg-liste">
        {liste.map((b) => (
          <button key={b.id} type="button" className="lg-row lg-row-btn" onClick={() => setEdition(depuisBillet(b))}>
            <span className="lg-avatar lg-avatar-txt is-staff" style={{ width: 34, height: 34 }}>
              {b.sens === "retour" ? "🛫" : "🛬"}
            </span>
            <div className="lg-row-main">
              {b.prixTtc != null ? (
                <span style={{ fontWeight: 700, color: "#0f172a" }}>
                  {mad(b.prixTtc, b.devise)}
                  {b.prixParPersonne ? " / pers." : ""}
                </span>
              ) : null}
              <strong>{b.nom}</strong>
              <span>
                {b.numeroVol ?? "Vol"} · {b.origine ?? "?"} → {b.destination ?? "?"} · {logDate(b.dateVol)} {b.heureDepart ? `· ${b.heureDepart}` : ""} {b.pnr ? `· ${b.pnr}` : ""}
              </span>
            </div>
            <div className="lg-row-side">
              <span className="lg-chip" style={{ background: b.statut === "valide" ? "#dcfce7" : b.statut === "rejete" ? "#fee2e2" : "#fef3c7", color: b.statut === "valide" ? VERT : b.statut === "rejete" ? ROUGE : "#b45309" }}>
                {b.statut === "valide" ? "Validé" : b.statut === "rejete" ? "Rejeté" : "À valider"}
              </span>
              <span className="lg-chip" style={{ background: b.billetEmis ? "#dcfce7" : "#e2e8f0", color: b.billetEmis ? VERT : "#475569" }}>
                {b.billetEmis ? "Billet émis" : "Réservation"}
              </span>
              {b.prixTtc != null || b.billetEmis ? (
                <span className="lg-chip" style={{ background: PAIEMENT[b.paiementStatut].bg, color: PAIEMENT[b.paiementStatut].c }}>
                  {PAIEMENT[b.paiementStatut].l}
                </span>
              ) : null}
              {b.numeroBillet ? <span className="lg-muted">Billet {b.numeroBillet}</span> : null}
              {b.utiliserPourPresence ? <span className="lg-muted">→ présence</span> : null}
            </div>
          </button>
        ))}
      </div>

      {edition ? (
        <Feuille
          titre={edition.id ? "Billet d'avion" : "Nouveau billet (saisie manuelle)"}
          onClose={() => setEdition(null)}
          pied={
            <div className="lg-pied-actions lg-wrap">
              {edition.id ? (
                <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" style={{ color: ROUGE }} onClick={() => void supprimer(edition.id!)}>
                  Supprimer
                </button>
              ) : null}
              <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => void enregistrer([edition], "rejete")} disabled={pending}>
                Rejeter
              </button>
              <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => void enregistrer([edition], "a_valider")} disabled={pending}>
                Enregistrer à valider
              </button>
              <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={() => void enregistrer([edition], "valide")} disabled={pending}>
                Valider
              </button>
            </div>
          }
        >
          {msg && !msg.ok ? <p className="lg-erreur">{msg.t}</p> : null}
          <BilletForm b={edition} personnes={load.personnes} onChange={(p) => setEdition((e) => ({ ...e!, ...p }))} />
          <Champ label="Notes">
            <input className="v3-input" value={edition.notes} onChange={(e) => setEdition({ ...edition, notes: e.target.value })} />
          </Champ>
        </Feuille>
      ) : null}
    </div>
  );
}
