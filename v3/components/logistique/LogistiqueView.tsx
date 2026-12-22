"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { logLignesActives, type LogLoad } from "@/v3/lib/logistique-types";
import { BilletsOnglet } from "./BilletsOnglet";
import { LettreEditeur } from "./LettreEditeur";
import { LettreFiche } from "./LettreFiche";
import { ArriveesOnglet, HebergementsOnglet, HistoriqueOnglet, LettresOnglet, TableauDeBord } from "./Onglets";
import { ParametresOnglet } from "./ParametresOnglet";
import { PresencesOnglet } from "./PresencesOnglet";
import { DemandesJoueursOnglet } from "./DemandesJoueursOnglet";
import type { DemandesLogLoad } from "@/v3/lib/joueur-logistique.server";

export type LogOnglet = "tableau" | "lettres" | "hebergements" | "billets" | "mouvements" | "presences" | "demandes" | "historique" | "parametres";

const ONGLETS: { id: LogOnglet; label: string; emoji: string }[] = [
  { id: "tableau", label: "Tableau de bord", emoji: "📊" },
  { id: "lettres", label: "Lettres d'hébergement", emoji: "✉️" },
  { id: "hebergements", label: "Hébergements", emoji: "🛏️" },
  { id: "billets", label: "Billets d'avion", emoji: "✈️" },
  { id: "mouvements", label: "Arrivées et départs", emoji: "🧳" },
  { id: "presences", label: "Suivi des présences", emoji: "👥" },
  { id: "demandes", label: "Demandes joueurs", emoji: "📨" },
  { id: "historique", label: "Historique et archives", emoji: "🗂️" },
  { id: "parametres", label: "Paramètres et connexions", emoji: "⚙️" },
];

export function LogistiqueView({ load, demandes }: { load: LogLoad; demandes?: DemandesLogLoad }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const ongletUrl = params.get("onglet") as LogOnglet | null;
  const [onglet, setOnglet] = useState<LogOnglet>(ONGLETS.some((o) => o.id === ongletUrl) ? ongletUrl! : "tableau");
  const [edition, setEdition] = useState<{ id: string | null } | null>(null);
  const [fiche, setFiche] = useState<{ id: string; apercu: boolean } | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(params.toString());
    if (q.get("onglet") === onglet) return;
    q.set("onglet", onglet);
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onglet]);

  const lettreEditee = edition?.id ? load.lettres.find((l) => l.id === edition.id) ?? null : null;
  const lettreFiche = fiche ? load.lettres.find((l) => l.id === fiche.id) ?? null : null;
  const aTraiter = useMemo(
    () => load.lettres.filter((l) => l.statut === "brouillon" || l.statut === "validee").length,
    [load.lettres]
  );
  const demandesATraiter = (demandes?.demandes ?? []).filter((d) => d.statut === "en_attente" || d.statut === "info_requise").length;
  const billetsAValider = load.billets.filter((b) => b.statut === "a_valider").length;
  const enCours = useMemo(
    () => logLignesActives(load.lettres).filter((l) => l.dateArrivee <= load.today && l.dateDepart > load.today).length,
    [load.lettres, load.today]
  );

  if (!load.ready) {
    return (
      <div className="lg-page">
        <p className="v3-h1">Logistique</p>
        <p className="lg-erreur">{load.error ?? "Chargement impossible."}</p>
      </div>
    );
  }

  const ctx = {
    load,
    ouvrirLettre: (id: string) => setFiche({ id, apercu: false }),
    nouvelleLettre: () => setEdition({ id: null }),
    allerA: setOnglet,
    rafraichir: () => router.refresh(),
  };

  return (
    <div className="lg-page">
      <header className="lg-header">
        <div style={{ minWidth: 0 }}>
          <p className="lg-titre">Logistique</p>
          <p className="lg-sous">Espace privé · hébergement, voyages et présences · {enCours} personne{enCours > 1 ? "s" : ""} hébergée{enCours > 1 ? "s" : ""} aujourd'hui</p>
        </div>
        <button type="button" className="v3-btn v3-btn-primary lg-cta" onClick={() => setEdition({ id: null })}>
          ＋ Nouvelle lettre
        </button>
      </header>

      <nav className="lg-onglets" aria-label="Sections Logistique">
        {ONGLETS.map((o) => (
          <button key={o.id} type="button" data-active={onglet === o.id ? "true" : "false"} onClick={() => setOnglet(o.id)}>
            <span aria-hidden="true">{o.emoji}</span> {o.label}
            {o.id === "lettres" && aTraiter ? <span className="lg-badge">{aTraiter}</span> : null}
            {o.id === "demandes" && demandesATraiter ? <span className="lg-badge">{demandesATraiter}</span> : null}
            {o.id === "billets" && billetsAValider ? <span className="lg-badge">{billetsAValider}</span> : null}
          </button>
        ))}
      </nav>

      <div className="lg-contenu">
        {onglet === "tableau" ? <TableauDeBord {...ctx} /> : null}
        {onglet === "lettres" ? <LettresOnglet {...ctx} /> : null}
        {onglet === "hebergements" ? <HebergementsOnglet {...ctx} /> : null}
        {onglet === "billets" ? <BilletsOnglet {...ctx} /> : null}
        {onglet === "mouvements" ? <ArriveesOnglet {...ctx} /> : null}
        {onglet === "presences" ? <PresencesOnglet {...ctx} /> : null}
        {onglet === "demandes" ? <DemandesJoueursOnglet load={load} demandes={demandes?.demandes ?? []} erreur={demandes && !demandes.ready ? demandes.error : null} /> : null}
        {onglet === "historique" ? <HistoriqueOnglet {...ctx} /> : null}
        {onglet === "parametres" ? <ParametresOnglet {...ctx} /> : null}
      </div>

      {edition ? (
        <LettreEditeur
          key={edition.id ?? "nouvelle"}
          lettre={lettreEditee}
          etablissements={load.etablissements}
          personnes={load.personnes}
          today={load.today}
          onClose={() => setEdition(null)}
          onSaved={(id, apercu) => {
            setEdition(null);
            setFiche({ id, apercu });
            router.refresh();
          }}
        />
      ) : null}
      {lettreFiche ? (
        <LettreFiche
          key={lettreFiche.id}
          lettre={lettreFiche}
          etablissement={load.etablissements.find((e) => e.id === lettreFiche.etablissementId) ?? null}
          today={load.today}
          apercuInitial={fiche?.apercu ?? false}
          onClose={() => setFiche(null)}
          onEdit={() => {
            setFiche(null);
            setEdition({ id: lettreFiche.id });
          }}
          onChanged={() => router.refresh()}
        />
      ) : fiche ? (
        <div className="lg-feuille-fond">
          <div className="lg-feuille" style={{ padding: 20 }}>Chargement de la lettre…</div>
        </div>
      ) : null}
    </div>
  );
}

export type LogCtx = {
  load: LogLoad;
  ouvrirLettre: (id: string) => void;
  nouvelleLettre: () => void;
  allerA: (o: LogOnglet) => void;
  rafraichir: () => void;
};
