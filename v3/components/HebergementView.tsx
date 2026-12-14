"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  deleteSejourAction,
  facturePdfUrlAction,
  factureStatutAction,
  saveFactureAction,
  saveSejourAction,
} from "@/v3/lib/hebergement-actions";
import {
  V3_HEB_PRIX_NUIT,
  V3_HEB_STATUT_LABELS,
  V3_MOIS_FR,
  type V3HebFacture,
  type V3HebFiltres,
  type V3HebLignePersonne,
  type V3HebLoad,
  type V3HebSejour,
  type V3HebStatutFacture,
  v3DateFr,
  v3Dh,
  v3HebFiltrer,
  v3HebMontant,
  v3HebNuitees,
  v3HebParMois,
  v3HebParPersonne,
  v3HebSituation,
} from "@/v3/lib/hebergement-types";

type Onglet = "mensuel" | "joueurs" | "staff" | "factures" | "sejours";

const ONGLETS: { id: Onglet; label: string }[] = [
  { id: "mensuel", label: "Suivi mensuel" },
  { id: "joueurs", label: "Joueurs" },
  { id: "staff", label: "Staff" },
  { id: "factures", label: "Factures FOS Agri" },
  { id: "sejours", label: "Séjours" },
];

function initiales(nom: string): string {
  return nom
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function Avatar({ nom, url }: { nom: string; url: string | null }) {
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="heb-avatar" src={url} alt="" loading="lazy" />;
  }
  return <span className="heb-avatar heb-avatar-txt">{initiales(nom)}</span>;
}

function StatutPill({ statut }: { statut: V3HebStatutFacture }) {
  return <span className={`heb-pill heb-pill-${statut}`}>{V3_HEB_STATUT_LABELS[statut]}</span>;
}

export function HebergementView({ load, canEdit }: { load: V3HebLoad; canEdit: boolean }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [onglet, setOnglet] = useState<Onglet>("mensuel");
  const [filtres, setFiltres] = useState<V3HebFiltres>({ annee: "", mois: "", type: "tous", personne: "" });
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [sejourEdit, setSejourEdit] = useState<V3HebSejour | "new" | null>(null);
  const [factureOpen, setFactureOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const annees = useMemo(
    () => [...new Set(load.sejours.map((s) => s.dateArrivee.slice(0, 4)))].sort().reverse(),
    [load.sejours],
  );
  const personnesFiltre = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of load.sejours) {
      if (filtres.type === "tous" || s.beneficiaireType === filtres.type) map.set(s.personneKey, s.nom);
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], "fr"));
  }, [load.sejours, filtres.type]);

  const filtres_ = useMemo(() => v3HebFiltrer(load.sejours, filtres), [load.sejours, filtres]);
  const filtreActif = Boolean(filtres.annee || filtres.mois || filtres.personne || filtres.type !== "tous");
  const situation = useMemo(
    () => v3HebSituation(filtres_, load.factures, !filtreActif),
    [filtres_, load.factures, filtreActif],
  );
  const mensuel = useMemo(() => v3HebParMois(filtres_), [filtres_]);
  const periodeActive = Boolean(filtres.annee || filtres.mois || filtres.personne);
  const reglees = useMemo(
    () => new Set(load.factures.filter((f) => f.statut === "reglee").map((f) => f.id)),
    [load.factures],
  );
  const joueurs = useMemo(
    () => v3HebParPersonne(load.sejours, filtres_, "joueur", reglees, periodeActive),
    [load.sejours, filtres_, reglees, periodeActive],
  );
  const staff = useMemo(
    () => v3HebParPersonne(load.sejours, filtres_, "staff", reglees, periodeActive),
    [load.sejours, filtres_, reglees, periodeActive],
  );
  const libellePeriode = filtres.mois
    ? `${V3_MOIS_FR[Number(filtres.mois) - 1] ?? ""}${filtres.annee ? ` ${filtres.annee}` : ""}`
    : filtres.annee
      ? filtres.annee
      : "Période";

  function refresh(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
    startTransition(() => router.refresh());
  }

  async function ouvrirPdf(id: string) {
    const res = await facturePdfUrlAction(id);
    if (res.ok && res.url) window.open(res.url, "_blank", "noopener");
    else setToast(res.error ?? "PDF indisponible.");
  }

  async function changerStatut(id: string, statut: V3HebStatutFacture) {
    const res = await factureStatutAction(id, statut);
    if (res.ok) refresh("Statut mis à jour ✓");
    else setToast(res.error);
  }

  async function supprimerSejour(s: V3HebSejour) {
    if (!window.confirm(`Supprimer le séjour de ${s.nom} du ${v3DateFr(s.dateArrivee)} ?`)) return;
    const res = await deleteSejourAction(s.id);
    if (res.ok) refresh("Séjour supprimé");
    else setToast(res.error);
  }

  async function exportExcel() {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = "CNE Planning — FRMT";
    const head = (ws: import("exceljs").Worksheet) => {
      ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
      ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF006233" } };
    };
    const sit = wb.addWorksheet("Situation");
    sit.columns = [
      { header: "Indicateur", key: "k", width: 32 },
      { header: "Valeur", key: "v", width: 20 },
    ];
    sit.addRows([
      { k: "Total dépenses (DH)", v: situation.totalDepenses },
      { k: "Nuitées", v: situation.nuitees },
      { k: "Dépenses joueurs (DH)", v: situation.joueurs },
      { k: "Dépenses staff (DH)", v: situation.staff },
      { k: "Factures réglées (DH)", v: situation.facturesReglees },
      { k: "Reste à régler (DH)", v: situation.resteARegler },
    ]);
    head(sit);
    const men = wb.addWorksheet("Mensuel");
    men.columns = [
      { header: "Mois", key: "label", width: 18 },
      { header: "Nuitées", key: "nuitees", width: 10 },
      { header: "Joueurs (DH)", key: "joueurs", width: 14 },
      { header: "Staff (DH)", key: "staff", width: 14 },
      { header: "Total (DH)", key: "total", width: 14 },
    ];
    men.addRows(mensuel);
    head(men);
    for (const [nom, rows] of [
      ["Joueurs", joueurs],
      ["Staff", staff],
    ] as const) {
      const ws = wb.addWorksheet(nom);
      ws.columns = [
        { header: "Nom", key: "nom", width: 28 },
        { header: "Nuitées", key: "nuitees", width: 10 },
        { header: "Période (DH)", key: "montantPeriode", width: 14 },
        { header: "Cumul (DH)", key: "cumul", width: 14 },
      ];
      ws.addRows(rows.map((r) => ({ nom: r.nom, nuitees: r.nuitees, montantPeriode: r.montantPeriode, cumul: r.cumul })));
      head(ws);
    }
    const sej = wb.addWorksheet("Séjours");
    sej.columns = [
      { header: "Bénéficiaire", key: "nom", width: 28 },
      { header: "Type", key: "type", width: 10 },
      { header: "Arrivée", key: "a", width: 12 },
      { header: "Départ", key: "d", width: 12 },
      { header: "Chambre", key: "c", width: 13 },
      { header: "Nuitées", key: "n", width: 9 },
      { header: "Montant (DH)", key: "m", width: 13 },
      { header: "Facture", key: "f", width: 14 },
    ];
    sej.addRows(
      filtres_.map((s) => ({
        nom: s.nom,
        type: s.beneficiaireType === "joueur" ? "Joueur" : "Staff",
        a: v3DateFr(s.dateArrivee),
        d: v3DateFr(s.dateDepart),
        c: s.typeChambre === "double" ? "Double" : "Individuelle",
        n: s.nbNuitees,
        m: s.montant,
        f: s.factureNumero ?? "",
      })),
    );
    head(sej);
    const fac = wb.addWorksheet("Factures");
    fac.columns = [
      { header: "N°", key: "numero", width: 16 },
      { header: "Date", key: "date", width: 12 },
      { header: "Montant (DH)", key: "montant", width: 14 },
      { header: "Statut", key: "statut", width: 14 },
    ];
    fac.addRows(
      load.factures.map((f) => ({
        numero: f.numero,
        date: v3DateFr(f.dateFacture),
        montant: f.montant,
        statut: V3_HEB_STATUT_LABELS[f.statut],
      })),
    );
    head(fac);
    const buf = await wb.xlsx.writeBuffer();
    telecharger(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), "hebergement-fos-agri.xlsx");
  }

  async function exportPdf() {
    const { jsPDF } = await import("jspdf");
    const autoTable = (await import("jspdf-autotable")).default;
    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    doc.setFontSize(15);
    doc.setTextColor(0, 98, 51);
    doc.text("Hébergement FOS Agri — Centre National FRMT", 14, 16);
    doc.setFontSize(9);
    doc.setTextColor(90, 90, 90);
    doc.text(`Édité le ${new Date().toLocaleDateString("fr-FR")}${filtreActif ? " — vue filtrée" : ""}`, 14, 22);
    autoTable(doc, {
      startY: 27,
      head: [["Indicateur", "Valeur"]],
      body: [
        ["Total dépenses", v3Dh(situation.totalDepenses)],
        ["Nuitées", String(situation.nuitees)],
        ["Dépenses joueurs", v3Dh(situation.joueurs)],
        ["Dépenses staff", v3Dh(situation.staff)],
        ["Factures réglées", v3Dh(situation.facturesReglees)],
        ["Reste à régler", v3Dh(situation.resteARegler)],
      ],
      headStyles: { fillColor: [0, 98, 51] },
      styles: { fontSize: 9 },
    });
    autoTable(doc, {
      head: [["Mois", "Nuitées", "Joueurs", "Staff", "Total"]],
      body: mensuel.map((m) => [m.label, String(m.nuitees), v3Dh(m.joueurs), v3Dh(m.staff), v3Dh(m.total)]),
      headStyles: { fillColor: [0, 98, 51] },
      styles: { fontSize: 9 },
    });
    autoTable(doc, {
      head: [["Joueur / Staff", "Nuitées", "Période", "Cumul"]],
      body: [...joueurs, ...staff].map((r) => [
        `${r.nom}${r.type === "staff" ? " (staff)" : ""}`,
        String(r.nuitees),
        v3Dh(r.montantPeriode),
        v3Dh(r.cumul),
      ]),
      headStyles: { fillColor: [0, 98, 51] },
      styles: { fontSize: 9 },
    });
    doc.save("hebergement-fos-agri.pdf");
  }

  return (
    <div className="heb">
      <div className="heb-head">
        <div>
          <h1 className="v3-h1">Hébergement FOS Agri</h1>
          <p className="v3-lead">
            {V3_HEB_PRIX_NUIT} DH par chambre et par nuit · {load.sejours.length} séjours · {load.factures.length} factures
          </p>
        </div>
        <div className="heb-actions">
          {canEdit ? (
            <>
              <button type="button" className="v3-btn v3-btn-primary" onClick={() => setSejourEdit("new")}>
                + Séjour
              </button>
              <button type="button" className="v3-btn" onClick={() => setFactureOpen(true)}>
                + Facture
              </button>
            </>
          ) : null}
          <button type="button" className="v3-btn v3-btn-ghost" onClick={() => void exportPdf()}>
            PDF
          </button>
          <button type="button" className="v3-btn v3-btn-ghost" onClick={() => void exportExcel()}>
            Excel
          </button>
        </div>
      </div>

      {load.error ? <p className="v3-notice">{load.error}</p> : null}

      <div className="heb-kpis">
        <div className="heb-kpi heb-kpi-main">
          <span>Total dépenses</span>
          <strong>{v3Dh(situation.totalDepenses)}</strong>
        </div>
        <div className="heb-kpi">
          <span>Nuitées</span>
          <strong>{situation.nuitees.toLocaleString("fr-FR")}</strong>
        </div>
        <div className="heb-kpi">
          <span>Joueurs</span>
          <strong>{v3Dh(situation.joueurs)}</strong>
        </div>
        <div className="heb-kpi">
          <span>Staff</span>
          <strong>{v3Dh(situation.staff)}</strong>
        </div>
        <div className="heb-kpi heb-kpi-ok">
          <span>Factures réglées</span>
          <strong>{v3Dh(situation.facturesReglees)}</strong>
        </div>
        <div className="heb-kpi heb-kpi-due">
          <span>Reste à régler</span>
          <strong>{v3Dh(situation.resteARegler)}</strong>
        </div>
      </div>

      <div className="heb-filtres">
        <select
          className="v3-input"
          value={filtres.annee}
          onChange={(e) => setFiltres((f) => ({ ...f, annee: e.target.value }))}
          aria-label="Année"
        >
          <option value="">Toutes les années</option>
          {annees.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <select
          className="v3-input"
          value={filtres.mois}
          onChange={(e) => setFiltres((f) => ({ ...f, mois: e.target.value }))}
          aria-label="Mois"
        >
          <option value="">Tous les mois</option>
          {V3_MOIS_FR.map((m, i) => (
            <option key={m} value={String(i + 1).padStart(2, "0")}>
              {m}
            </option>
          ))}
        </select>
        <div className="heb-seg" role="group" aria-label="Bénéficiaires">
          {(["tous", "joueur", "staff"] as const).map((t) => (
            <button
              key={t}
              type="button"
              data-active={filtres.type === t ? "true" : "false"}
              onClick={() => setFiltres((f) => ({ ...f, type: t, personne: "" }))}
            >
              {t === "tous" ? "Tous" : t === "joueur" ? "Joueurs" : "Staff"}
            </button>
          ))}
        </div>
        <select
          className="v3-input"
          value={filtres.personne}
          onChange={(e) => setFiltres((f) => ({ ...f, personne: e.target.value }))}
          aria-label="Personne"
        >
          <option value="">Toutes les personnes</option>
          {personnesFiltre.map(([k, nom]) => (
            <option key={k} value={k}>
              {nom}
            </option>
          ))}
        </select>
        {filtreActif ? (
          <button
            type="button"
            className="v3-btn v3-btn-ghost"
            onClick={() => setFiltres({ annee: "", mois: "", type: "tous", personne: "" })}
          >
            Réinitialiser
          </button>
        ) : null}
      </div>

      <nav className="heb-tabs" aria-label="Sections hébergement">
        {ONGLETS.map((o) => (
          <button key={o.id} type="button" data-active={onglet === o.id ? "true" : "false"} onClick={() => setOnglet(o.id)}>
            {o.label}
          </button>
        ))}
      </nav>

      {!load.sejours.length && !load.factures.length ? (
        <div className="v3-card v3-empty">
          <strong>Aucune donnée pour l’instant</strong>
          <p>
            Les séjours et factures FOS Agri apparaîtront ici dès leur saisie ou leur import.
            {canEdit ? " Utilise « + Séjour » et « + Facture »." : ""}
          </p>
        </div>
      ) : null}

      {onglet === "mensuel" && mensuel.length ? (
        <section className="heb-section">
          <div className="v3-card heb-chart">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={mensuel} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e4e9e4" />
                <XAxis dataKey="label" tickFormatter={(v) => String(v).slice(0, 3)} fontSize={11} />
                <YAxis fontSize={11} tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`} width={36} />
                <Tooltip formatter={(v) => v3Dh(Number(v))} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="joueurs" name="Joueurs" stackId="a" fill="#006233" radius={[0, 0, 0, 0]} />
                <Bar dataKey="staff" name="Staff" stackId="a" fill="#c1272d" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="heb-table-wrap">
            <table className="heb-table">
              <thead>
                <tr>
                  <th>Mois</th>
                  <th>Nuitées</th>
                  <th>Joueurs</th>
                  <th>Staff</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {mensuel.map((m) => (
                  <tr key={m.cle}>
                    <td>{m.label}</td>
                    <td>{m.nuitees}</td>
                    <td>{v3Dh(m.joueurs)}</td>
                    <td>{v3Dh(m.staff)}</td>
                    <td className="heb-strong">{v3Dh(m.total)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td>{situation.nuitees}</td>
                  <td>{v3Dh(situation.joueurs)}</td>
                  <td>{v3Dh(situation.staff)}</td>
                  <td className="heb-strong">{v3Dh(situation.totalDepenses)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      ) : null}

      {onglet === "joueurs" || onglet === "staff" ? (
        <section className="heb-section">
          {(onglet === "joueurs" ? joueurs : staff).length === 0 ? (
            <p className="v3-lead">Aucun séjour.</p>
          ) : null}
          {(onglet === "joueurs" ? joueurs : staff).map((p: V3HebLignePersonne) => (
            <div key={p.key} className="v3-card heb-personne">
              <button type="button" className="heb-personne-head" onClick={() => setOuvert(ouvert === p.key ? null : p.key)}>
                <Avatar nom={p.nom} url={p.photoUrl} />
                <span className="heb-personne-nom">
                  <strong>{p.nom}</strong>
                  <small>
                    {periodeActive ? p.nuiteesPeriode : p.nuitees} nuitées · {p.sejours.length} séjour
                    {p.sejours.length > 1 ? "s" : ""}
                  </small>
                </span>
                <span className="heb-personne-chiffres">
                  <small>{periodeActive ? libellePeriode : "Cumul"}</small>
                  <strong className="heb-green">{v3Dh(periodeActive ? p.montantPeriode : p.cumul)}</strong>
                  {periodeActive ? (
                    <small>Cumul {v3Dh(p.cumul)}</small>
                  ) : p.aRegler > 0 ? (
                    <small className="heb-a-regler">À régler {v3Dh(p.aRegler)}</small>
                  ) : (
                    <small className="heb-regle">✓ Tout réglé</small>
                  )}
                </span>
              </button>
              {ouvert === p.key ? (
                <ul className="heb-histo">
                  {p.sejours.map((s) => (
                    <li key={s.id}>
                      <span>
                        {v3DateFr(s.dateArrivee)} → {v3DateFr(s.dateDepart)}
                      </span>
                      <span>
                        {s.nbNuitees} n. · {s.typeChambre === "double" ? "Double" : "Indiv."}
                      </span>
                      <span className="heb-strong">{v3Dh(s.montant)}</span>
                      <span className={s.factureId && reglees.has(s.factureId) ? "heb-regle" : "heb-a-regler"}>
                        {s.factureId && reglees.has(s.factureId) ? "✓ Réglé" : s.factureId ? "À régler" : "Non facturé"}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ))}
        </section>
      ) : null}

      {onglet === "factures" ? (
        <section className="heb-section">
          {load.factures.length === 0 ? <p className="v3-lead">Aucune facture enregistrée.</p> : null}
          {load.factures.map((f: V3HebFacture) => (
            <div key={f.id} className="v3-card heb-facture">
              <div>
                <strong>N° {f.numero}</strong>
                <small>{v3DateFr(f.dateFacture)}</small>
              </div>
              <strong className="heb-facture-montant">{v3Dh(f.montant)}</strong>
              {canEdit ? (
                <select
                  className={`v3-input heb-pill-select heb-pill-${f.statut}`}
                  value={f.statut}
                  onChange={(e) => void changerStatut(f.id, e.target.value as V3HebStatutFacture)}
                  aria-label="Statut"
                >
                  <option value="reglee">Réglée</option>
                  <option value="a_regler">À régler</option>
                  <option value="non_renseigne">Non renseigné</option>
                </select>
              ) : (
                <StatutPill statut={f.statut} />
              )}
              <button type="button" className="v3-btn v3-btn-ghost" disabled={!f.hasPdf} onClick={() => void ouvrirPdf(f.id)}>
                {f.hasPdf ? "Voir PDF" : "Pas de PDF"}
              </button>
            </div>
          ))}
        </section>
      ) : null}

      {onglet === "sejours" ? (
        <section className="heb-section">
          <div className="heb-table-wrap">
            <table className="heb-table">
              <thead>
                <tr>
                  <th>Bénéficiaire</th>
                  <th>Arrivée</th>
                  <th>Départ</th>
                  <th>Chambre</th>
                  <th>Nuitées</th>
                  <th>Montant</th>
                  <th>Facture</th>
                  {canEdit ? <th /> : null}
                </tr>
              </thead>
              <tbody>
                {filtres_.map((s) => (
                  <tr key={s.id}>
                    <td>
                      {s.nom}
                      {s.beneficiaireType === "staff" ? <span className="heb-tag">staff</span> : null}
                    </td>
                    <td>{v3DateFr(s.dateArrivee)}</td>
                    <td>{v3DateFr(s.dateDepart)}</td>
                    <td>{s.typeChambre === "double" ? "Double" : "Indiv."}</td>
                    <td>{s.nbNuitees}</td>
                    <td className="heb-strong">{v3Dh(s.montant)}</td>
                    <td>{s.factureNumero ?? "—"}</td>
                    {canEdit ? (
                      <td className="heb-row-actions">
                        <button type="button" className="v3-btn v3-btn-ghost" onClick={() => setSejourEdit(s)}>
                          Modifier
                        </button>
                        <button type="button" className="v3-btn v3-btn-ghost heb-danger" onClick={() => void supprimerSejour(s)}>
                          ✕
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {sejourEdit ? (
        <SejourModal
          load={load}
          sejour={sejourEdit === "new" ? null : sejourEdit}
          onClose={() => setSejourEdit(null)}
          onSaved={() => {
            setSejourEdit(null);
            refresh("Séjour enregistré ✓");
          }}
        />
      ) : null}
      {factureOpen ? (
        <FactureModal
          load={load}
          onClose={() => setFactureOpen(false)}
          onSaved={() => {
            setFactureOpen(false);
            refresh("Facture enregistrée ✓");
          }}
        />
      ) : null}
      {toast ? <div className="heb-toast">{toast}</div> : null}
    </div>
  );
}

function telecharger(blob: Blob, nom: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function SejourModal({
  load,
  sejour,
  onClose,
  onSaved,
}: {
  load: V3HebLoad;
  sejour: V3HebSejour | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const initialKey = sejour && !sejour.personneKey.startsWith("l:") ? sejour.personneKey : "";
  const [personneKey, setPersonneKey] = useState(initialKey);
  const [libre, setLibre] = useState(Boolean(sejour && sejour.personneKey.startsWith("l:")));
  const [nomLibre, setNomLibre] = useState(sejour && sejour.personneKey.startsWith("l:") ? sejour.nom : "");
  const [typeLibre, setTypeLibre] = useState<"joueur" | "staff">(sejour?.beneficiaireType ?? "staff");
  const [arrivee, setArrivee] = useState(sejour?.dateArrivee ?? "");
  const [depart, setDepart] = useState(sejour?.dateDepart ?? "");
  const [chambre, setChambre] = useState<"individuelle" | "double">(sejour?.typeChambre ?? "individuelle");
  const [partagee, setPartagee] = useState(false);
  const [reference, setReference] = useState(sejour?.referenceLettre ?? "");
  const [notes, setNotes] = useState(sejour?.notes ?? "");
  const [factureId, setFactureId] = useState(sejour?.factureId ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nuitees = arrivee && depart ? v3HebNuitees(arrivee, depart) : 0;
  const montant = v3HebMontant(nuitees, chambre, partagee);

  const chevauchement = useMemo(() => {
    const key = libre ? `l:${nomLibre.trim().toLowerCase()}` : personneKey;
    if (!key || !arrivee || !depart) return null;
    return (
      load.sejours.find(
        (s) => s.personneKey === key && s.id !== sejour?.id && s.dateArrivee < depart && arrivee < s.dateDepart,
      ) ?? null
    );
  }, [libre, nomLibre, personneKey, arrivee, depart, load.sejours, sejour?.id]);

  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res = await saveSejourAction({
      id: sejour?.id,
      personneKey: libre ? "" : personneKey,
      nomLibre,
      typeLibre,
      dateArrivee: arrivee,
      dateDepart: depart,
      typeChambre: chambre,
      partagee,
      referenceLettre: reference,
      notes,
      factureId: factureId || null,
    });
    setPending(false);
    if (res.ok) onSaved();
    else setError(res.error);
  }

  return (
    <div className="v3-modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <form className="v3-modal heb-modal" onClick={(e) => e.stopPropagation()} onSubmit={(e) => void enregistrer(e)}>
        <div className="v3-modal-head">
          <strong>{sejour ? "Modifier le séjour" : "Nouveau séjour"}</strong>
          <button type="button" className="v3-btn v3-btn-ghost" onClick={onClose}>
            Fermer
          </button>
        </div>

        <label className="heb-label">Bénéficiaire</label>
        {!libre ? (
          <select className="v3-input" value={personneKey} onChange={(e) => setPersonneKey(e.target.value)} required>
            <option value="">Choisir…</option>
            <optgroup label="Joueurs">
              {load.personnes
                .filter((p) => p.type === "joueur")
                .map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.nom}
                  </option>
                ))}
            </optgroup>
            <optgroup label="Staff">
              {load.personnes
                .filter((p) => p.type === "staff")
                .map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.nom}
                  </option>
                ))}
            </optgroup>
          </select>
        ) : (
          <div className="heb-row">
            <input
              className="v3-input"
              placeholder="Nom et prénom"
              value={nomLibre}
              onChange={(e) => setNomLibre(e.target.value)}
              required
            />
            <select className="v3-input" value={typeLibre} onChange={(e) => setTypeLibre(e.target.value as "joueur" | "staff")}>
              <option value="staff">Staff</option>
              <option value="joueur">Joueur</option>
            </select>
          </div>
        )}
        <button type="button" className="heb-link" onClick={() => setLibre((v) => !v)}>
          {libre ? "Choisir dans la liste" : "Personne hors liste (saisie libre)"}
        </button>

        <div className="heb-row">
          <div>
            <label className="heb-label">Arrivée</label>
            <input className="v3-input" type="date" value={arrivee} onChange={(e) => setArrivee(e.target.value)} required />
          </div>
          <div>
            <label className="heb-label">Départ</label>
            <input className="v3-input" type="date" value={depart} onChange={(e) => setDepart(e.target.value)} required />
          </div>
        </div>

        <label className="heb-label">Chambre</label>
        <div className="heb-seg" role="group">
          {(["individuelle", "double"] as const).map((c) => (
            <button key={c} type="button" data-active={chambre === c ? "true" : "false"} onClick={() => setChambre(c)}>
              {c === "individuelle" ? "Individuelle" : "Double"}
            </button>
          ))}
        </div>
        {chambre === "double" ? (
          <label className="v3-check">
            <input type="checkbox" checked={partagee} onChange={(e) => setPartagee(e.target.checked)} />
            Chambre partagée avec une autre personne enregistrée (compter la moitié)
          </label>
        ) : null}

        <div className="heb-calc">
          <span>
            <small>Nuitées</small>
            <strong>{nuitees}</strong>
          </span>
          <span>
            <small>Montant</small>
            <strong>{v3Dh(montant)}</strong>
          </span>
        </div>
        {chevauchement ? (
          <p className="heb-warn">
            ⚠ Chevauche le séjour du {v3DateFr(chevauchement.dateArrivee)} au {v3DateFr(chevauchement.dateDepart)}.
          </p>
        ) : null}

        <div className="heb-row">
          <div>
            <label className="heb-label">Réf. lettre (optionnel)</label>
            <input className="v3-input" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="HEB-2026-12-1" />
          </div>
          <div>
            <label className="heb-label">Facture (optionnel)</label>
            <select className="v3-input" value={factureId} onChange={(e) => setFactureId(e.target.value)}>
              <option value="">Non facturé</option>
              {load.factures.map((f) => (
                <option key={f.id} value={f.id}>
                  N° {f.numero}
                </option>
              ))}
            </select>
          </div>
        </div>
        <label className="heb-label">Note</label>
        <textarea className="v3-input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />

        {error ? <p className="heb-warn">{error}</p> : null}
        <button type="submit" className="v3-btn v3-btn-primary heb-submit" disabled={pending || nuitees <= 0}>
          {pending ? "Enregistrement…" : "Enregistrer"}
        </button>
      </form>
    </div>
  );
}

function FactureModal({ load, onClose, onSaved }: { load: V3HebLoad; onClose: () => void; onSaved: () => void }) {
  const [numero, setNumero] = useState("");
  const [date, setDate] = useState("");
  const [montant, setMontant] = useState("");
  const [statut, setStatut] = useState<V3HebStatutFacture>("a_regler");
  const [notes, setNotes] = useState("");
  const [pdf, setPdf] = useState<File | null>(null);
  const [sejourIds, setSejourIds] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nonFactures = load.sejours.filter((s) => !s.factureId);
  const totalCoche = nonFactures.filter((s) => sejourIds.includes(s.id)).reduce((a, s) => a + s.montant, 0);

  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    let pdfPath: string | null = null;
    if (pdf) {
      if (pdf.type !== "application/pdf") {
        setPending(false);
        setError("Le fichier doit être un PDF.");
        return;
      }
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setPending(false);
        setError("Stockage indisponible.");
        return;
      }
      const path = `${numero.trim().replace(/[^\w-]+/g, "_") || "facture"}/${Date.now()}.pdf`;
      const up = await supabase.storage.from("fosagri-factures").upload(path, pdf, {
        contentType: "application/pdf",
        upsert: false,
      });
      if (up.error) {
        setPending(false);
        setError("Envoi du PDF impossible.");
        return;
      }
      pdfPath = path;
    }
    const res = await saveFactureAction({
      numero,
      dateFacture: date,
      montant: Number(montant.replace(",", ".")) || 0,
      statut,
      notes,
      sejourIds,
      pdfPath,
    });
    setPending(false);
    if (res.ok) onSaved();
    else setError(res.error);
  }

  return (
    <div className="v3-modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <form className="v3-modal heb-modal" onClick={(e) => e.stopPropagation()} onSubmit={(e) => void enregistrer(e)}>
        <div className="v3-modal-head">
          <strong>Nouvelle facture FOS Agri</strong>
          <button type="button" className="v3-btn v3-btn-ghost" onClick={onClose}>
            Fermer
          </button>
        </div>
        <div className="heb-row">
          <div>
            <label className="heb-label">N° facture</label>
            <input className="v3-input" value={numero} onChange={(e) => setNumero(e.target.value)} required />
          </div>
          <div>
            <label className="heb-label">Date</label>
            <input className="v3-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
        <div className="heb-row">
          <div>
            <label className="heb-label">Montant (DH)</label>
            <input
              className="v3-input"
              inputMode="decimal"
              value={montant}
              onChange={(e) => setMontant(e.target.value)}
              placeholder={totalCoche ? String(totalCoche) : "0"}
              required
            />
          </div>
          <div>
            <label className="heb-label">Statut</label>
            <select className="v3-input" value={statut} onChange={(e) => setStatut(e.target.value as V3HebStatutFacture)}>
              <option value="a_regler">À régler</option>
              <option value="reglee">Réglée</option>
              <option value="non_renseigne">Non renseigné</option>
            </select>
          </div>
        </div>
        <label className="heb-label">PDF de la facture</label>
        <input className="v3-input" type="file" accept="application/pdf" onChange={(e) => setPdf(e.target.files?.[0] ?? null)} />

        {nonFactures.length ? (
          <>
            <label className="heb-label">Séjours couverts par cette facture</label>
            <div className="heb-check-list">
              {nonFactures.map((s) => (
                <label key={s.id} className="v3-check">
                  <input
                    type="checkbox"
                    checked={sejourIds.includes(s.id)}
                    onChange={(e) =>
                      setSejourIds((ids) => (e.target.checked ? [...ids, s.id] : ids.filter((x) => x !== s.id)))
                    }
                  />
                  {s.nom} · {v3DateFr(s.dateArrivee)} → {v3DateFr(s.dateDepart)} · {v3Dh(s.montant)}
                </label>
              ))}
            </div>
            {sejourIds.length ? (
              <p className="v3-lead">
                Total des séjours cochés : <strong>{v3Dh(totalCoche)}</strong>
              </p>
            ) : null}
          </>
        ) : null}
        <label className="heb-label">Note</label>
        <textarea className="v3-input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        {error ? <p className="heb-warn">{error}</p> : null}
        <button type="submit" className="v3-btn v3-btn-primary heb-submit" disabled={pending}>
          {pending ? "Enregistrement…" : "Enregistrer la facture"}
        </button>
      </form>
    </div>
  );
}
