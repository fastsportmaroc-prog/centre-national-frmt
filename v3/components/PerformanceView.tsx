"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ajouterAuSuiviAction,
  consentementAction,
  deconnecterWhoopAction,
  deleteSuiviAction,
  lienWhoopAction,
  modeDemoAction,
  retirerDuSuiviAction,
  saveSuiviAction,
  syncWhoopAction,
  type V3PerfSuiviInput,
} from "@/v3/lib/performance-actions";
import {
  V3_PERF_ALERTE_LABEL,
  V3_PERF_PERIODES,
  V3_PERF_ZONE_COULEUR,
  v3Arrondi,
  v3DureeHm,
  v3IsoJour,
  v3Moyenne,
  v3PerfAcwr,
  v3PerfAlertes,
  v3PerfBaseline,
  v3PerfDebutPeriode,
  v3PerfDernier,
  v3PerfJoursFusion,
  v3PerfZone,
  type V3PerfConnexion,
  type V3PerfJour,
  type V3PerfJoueur,
  type V3PerfLoad,
  type V3PerfPeriode,
} from "@/v3/lib/performance-types";

type Vue = "dashboard" | "individuel" | "sommeil" | "charge" | "alertes" | "rapports" | "whoop";

const VUES: { id: Vue; label: string }[] = [
  { id: "dashboard", label: "Tableau de bord" },
  { id: "individuel", label: "Suivi individuel" },
  { id: "sommeil", label: "Sommeil & récupération" },
  { id: "charge", label: "Charge d’entraînement" },
  { id: "alertes", label: "Alertes & observations" },
  { id: "rapports", label: "Rapports" },
  { id: "whoop", label: "Connexions WHOOP" },
];

type Props = {
  load: V3PerfLoad;
  role: "admin" | "coach" | "consultation" | "joueur";
  selfId: string | null;
};

function initiales(nom: string) {
  return nom
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

function Avatar({ j, size = 44 }: { j: V3PerfJoueur; size?: number }) {
  if (j.photoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="perf-avatar" style={{ width: size, height: size }} src={j.photoUrl} alt="" loading="lazy" />;
  }
  return (
    <span className="perf-avatar perf-avatar-txt" style={{ width: size, height: size }}>
      {initiales(j.nom)}
    </span>
  );
}

function Anneau({ valeur, size = 58 }: { valeur: number | null; size?: number }) {
  const zone = v3PerfZone(valeur);
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  const pct = valeur == null ? 0 : Math.max(0, Math.min(100, valeur)) / 100;
  return (
    <svg className="perf-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-label="Récupération">
      <circle cx={size / 2} cy={size / 2} r={r} stroke="#e5e7eb" strokeWidth="6" fill="none" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={V3_PERF_ZONE_COULEUR[zone]}
        strokeWidth="6"
        fill="none"
        strokeLinecap="round"
        strokeDasharray={`${c * pct} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text x="50%" y="52%" dominantBaseline="middle" textAnchor="middle" fontSize={size / 4} fontWeight="800" fill="#0f172a">
        {valeur == null ? "—" : `${valeur}%`}
      </text>
    </svg>
  );
}

const STATUT_LABEL: Record<V3PerfConnexion["statut"], string> = {
  non_connecte: "Non connecté",
  en_attente: "En attente",
  connecte: "Connecté",
  erreur: "Erreur",
  revoque: "Déconnecté",
};

function StatutWhoop({ cx }: { cx: V3PerfConnexion | undefined }) {
  const s = cx?.statut ?? "non_connecte";
  return <span className={`perf-pill perf-pill-${s}`}>{STATUT_LABEL[s]}</span>;
}

function SourceTag({ source }: { source: "whoop" | "demo" | "staff" | null }) {
  if (!source) return <span className="perf-src perf-src-none">Indisponible</span>;
  if (source === "demo") return <span className="perf-src perf-src-demo">DÉMO</span>;
  if (source === "staff") return <span className="perf-src perf-src-staff">Saisie staff</span>;
  return <span className="perf-src perf-src-whoop">WHOOP</span>;
}

function dateCourte(iso: string) {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

function quand(iso: string | null) {
  if (!iso) return "Jamais";
  const d = new Date(iso);
  return `${d.toLocaleDateString("fr-FR")} ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
}

const SUIVI_VIDE = (joueurId: string): V3PerfSuiviInput => ({
  joueurId,
  date: v3IsoJour(new Date()),
  poidsKg: "",
  fatigue: "",
  sommeilRessenti: "",
  douleurs: "",
  douleursZone: "",
  motivation: "",
  dureeMin: "",
  rpe: "",
  observations: "",
  recommandations: "",
});

export function PerformanceView({ load, role, selfId }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const estJoueur = role === "joueur";
  const isAdmin = role === "admin";
  const canSaisir = role === "admin" || role === "coach";
  const [vue, setVue] = useState<Vue>(estJoueur ? "individuel" : "dashboard");
  const [periode, setPeriode] = useState<V3PerfPeriode>("30");
  const [recherche, setRecherche] = useState("");
  const [categorie, setCategorie] = useState("");
  const [coach, setCoach] = useState("");
  const [joueurSel, setJoueurSel] = useState<string>(selfId ?? load.joueurs[0]?.id ?? "");
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [lien, setLien] = useState<{ joueurId: string; url: string } | null>(null);
  const [form, setForm] = useState<V3PerfSuiviInput | null>(null);
  const [ajoutId, setAjoutId] = useState("");

  const jours = useMemo(() => v3PerfJoursFusion(load.jours), [load.jours]);
  const debut = v3PerfDebutPeriode(periode);
  const joursPeriode = useMemo(() => jours.filter((j) => j.date >= debut), [jours, debut]);
  const alertes = useMemo(() => v3PerfAlertes(load, jours), [load, jours]);
  const cxDe = (id: string) => load.connexions.find((c) => c.joueurId === id);

  const categories = useMemo(
    () => [...new Set(load.joueurs.map((j) => j.categorie).filter(Boolean) as string[])].sort(),
    [load.joueurs],
  );
  const coachs = useMemo(
    () => [...new Set(load.joueurs.map((j) => j.coach).filter(Boolean) as string[])].sort(),
    [load.joueurs],
  );
  const joueursFiltres = load.joueurs.filter(
    (j) =>
      (!recherche || j.nom.toLowerCase().includes(recherche.toLowerCase())) &&
      (!categorie || j.categorie === categorie) &&
      (!coach || j.coach === coach),
  );
  const idsFiltres = new Set(joueursFiltres.map((j) => j.id));

  function notifier(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  }

  async function lancer(cle: string, fn: () => Promise<{ ok: boolean; error: string | null; info?: string | null; url?: string | null }>, okMsg: string) {
    setBusy(cle);
    const r = await fn();
    setBusy(null);
    if (!r.ok) {
      notifier(r.error ?? "Erreur.");
      return r;
    }
    notifier(r.info ?? okMsg);
    startTransition(() => router.refresh());
    return r;
  }

  const derniereSync = load.connexions
    .map((c) => c.derniereSync)
    .filter(Boolean)
    .sort()
    .reverse()[0] ?? null;

  // ---------- indicateurs du tableau de bord ----------
  const derniers = joueursFiltres.map((j) => v3PerfDernier(jours, j.id)).filter(Boolean) as V3PerfJour[];
  const kpi = {
    suivis: joueursFiltres.length,
    connectes: joueursFiltres.filter((j) => cxDe(j.id)?.statut === "connecte").length,
    recup: v3Moyenne(derniers.map((d) => d.recovery)),
    sommeil: v3Moyenne(joursPeriode.filter((d) => idsFiltres.has(d.joueurId)).map((d) => d.sleepMin)),
    strain: v3Moyenne(joursPeriode.filter((d) => idsFiltres.has(d.joueurId)).map((d) => d.strain)),
    chargeStaff: v3Moyenne(
      joueursFiltres.map((j) => {
        const a = v3PerfAcwr(load.suivi, j.id);
        return a.aigue || null;
      }),
    ),
    attention: new Set(alertes.filter((a) => a.niveau === "attention" && idsFiltres.has(a.joueurId)).map((a) => a.joueurId)).size,
  };

  const filtresBar = (
    <div className="perf-filtres">
      <input className="v3-input" placeholder="Rechercher un joueur" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
      <select className="v3-input" value={categorie} onChange={(e) => setCategorie(e.target.value)}>
        <option value="">Toutes catégories</option>
        {categories.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      <select className="v3-input" value={coach} onChange={(e) => setCoach(e.target.value)}>
        <option value="">Tous entraîneurs</option>
        {coachs.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      <div className="heb-seg" role="group" aria-label="Période">
        {V3_PERF_PERIODES.map((p) => (
          <button key={p.id} type="button" data-active={periode === p.id ? "true" : "false"} onClick={() => setPeriode(p.id)}>
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );

  // ---------- fiche individuelle ----------
  const joueur = load.joueurs.find((j) => j.id === joueurSel) ?? null;
  const joursJ = jours.filter((d) => d.joueurId === joueurSel && d.date >= debut);
  const dernierJ = joueur ? v3PerfDernier(jours, joueur.id) : null;
  const suiviJ = load.suivi.filter((s) => s.joueurId === joueurSel);
  const actJ = load.activites.filter((a) => a.joueurId === joueurSel && a.debut.slice(0, 10) >= debut);
  const chargeParJour = new Map<string, number>();
  for (const s of suiviJ) if (s.date >= debut) chargeParJour.set(s.date, (chargeParJour.get(s.date) ?? 0) + (s.charge ?? 0));
  const serie = joursJ.map((d) => ({
    date: dateCourte(d.date),
    recup: d.recovery,
    hrv: d.hrv,
    rhr: d.rhr,
    sommeil: d.sleepMin != null ? Math.round((d.sleepMin / 60) * 10) / 10 : null,
    perfSommeil: d.sleepPerf,
    strain: d.strain,
    charge: chargeParJour.get(d.date) ?? null,
  }));
  const serieCharge = [...new Set([...joursJ.map((d) => d.date), ...chargeParJour.keys()])]
    .sort()
    .map((date) => ({
      date: dateCourte(date),
      strain: joursJ.find((d) => d.date === date)?.strain ?? null,
      charge: chargeParJour.get(date) ?? null,
    }));

  type Champ = "recovery" | "hrv" | "rhr" | "sleepMin" | "strain" | "respRate";
  const tuile = (label: string, champ: keyof V3PerfJour, format: (v: number | null) => string, baseline?: Champ, inverse = false) => {
    const v = (dernierJ?.[champ] as number | null) ?? null;
    const moy = v3Moyenne(joursJ.map((d) => d[champ] as number | null));
    const base = baseline && dernierJ ? v3PerfBaseline(jours, joueurSel, baseline, dernierJ.date) : null;
    const delta = v != null && base ? ((v - base) / base) * 100 : null;
    const bon = delta == null ? null : inverse ? delta <= 0 : delta >= 0;
    return (
      <div className="perf-tile" key={label}>
        <span className="perf-tile-label">{label}</span>
        <strong>{format(v)}</strong>
        <small>Moy. période : {format(moy)}</small>
        {delta != null && Math.abs(delta) >= 1 ? (
          <small className={bon ? "perf-up" : "perf-down"}>
            {delta > 0 ? "▲" : "▼"} {v3Arrondi(Math.abs(delta))} % vs habituelle
          </small>
        ) : base ? (
          <small className="perf-muted">≈ habituelle</small>
        ) : null}
      </div>
    );
  };

  async function exporterExcel() {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Performance");
    ws.addRow([`Rapport Performance — Centre National FRMT — période ${V3_PERF_PERIODES.find((p) => p.id === periode)?.label}`]);
    ws.getRow(1).font = { bold: true, size: 14, color: { argb: "FF006233" } };
    ws.addRow([`Édité le ${new Date().toLocaleDateString("fr-FR")}${load.modeDemo ? " — contient des données DÉMO" : ""}`]);
    ws.addRow([]);
    const head = ws.addRow([
      "Joueur",
      "Catégorie",
      "WHOOP",
      "Récup. dernière (%)",
      "Récup. moy. (%)",
      "HRV moy. (ms)",
      "FC repos moy.",
      "Sommeil moy.",
      "Strain moy.",
      "Charge staff 7 j",
      "Ratio aigu/chronique",
      "Alertes",
    ]);
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF006233" } }));
    for (const j of joueursFiltres) {
      const dj = joursPeriode.filter((d) => d.joueurId === j.id);
      const a = v3PerfAcwr(load.suivi, j.id);
      ws.addRow([
        j.nom,
        j.categorie ?? "",
        STATUT_LABEL[cxDe(j.id)?.statut ?? "non_connecte"],
        v3PerfDernier(jours, j.id)?.recovery ?? "",
        v3Moyenne(dj.map((d) => d.recovery)) != null ? Math.round(v3Moyenne(dj.map((d) => d.recovery))!) : "",
        v3Moyenne(dj.map((d) => d.hrv)) != null ? Math.round(v3Moyenne(dj.map((d) => d.hrv))!) : "",
        v3Moyenne(dj.map((d) => d.rhr)) != null ? Math.round(v3Moyenne(dj.map((d) => d.rhr))!) : "",
        v3DureeHm(v3Moyenne(dj.map((d) => d.sleepMin))),
        v3Moyenne(dj.map((d) => d.strain)) != null ? Math.round(v3Moyenne(dj.map((d) => d.strain))! * 10) / 10 : "",
        a.aigue || "",
        a.ratio != null ? Math.round(a.ratio * 100) / 100 : "",
        alertes.filter((x) => x.joueurId === j.id).map((x) => V3_PERF_ALERTE_LABEL[x.type]).join(", "),
      ]);
    }
    ws.columns.forEach((c, i) => (c.width = i === 0 ? 28 : i === 11 ? 40 : 16));
    const buf = await wb.xlsx.writeBuffer();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    a.download = `Performance CNE ${v3IsoJour(new Date())}.xlsx`;
    a.click();
  }

  async function exporterPdf() {
    const { jsPDF } = await import("jspdf");
    const autoTable = (await import("jspdf-autotable")).default;
    const doc = new jsPDF({ orientation: "landscape" });
    doc.setFillColor(0, 98, 51);
    doc.rect(0, 0, 297, 18, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(14);
    doc.text("Rapport général Performance — Centre National FRMT", 12, 12);
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(9);
    doc.text(
      `Période : ${V3_PERF_PERIODES.find((p) => p.id === periode)?.label} — édité le ${new Date().toLocaleDateString("fr-FR")}${load.modeDemo ? " — DONNÉES DÉMO" : ""}`,
      12,
      25,
    );
    autoTable(doc, {
      startY: 30,
      headStyles: { fillColor: [0, 98, 51] },
      styles: { fontSize: 8 },
      head: [["Joueur", "Cat.", "Récup.", "HRV", "FC repos", "Sommeil", "Strain", "Charge 7 j", "A/C", "Alertes"]],
      body: joueursFiltres.map((j) => {
        const dj = joursPeriode.filter((d) => d.joueurId === j.id);
        const a = v3PerfAcwr(load.suivi, j.id);
        return [
          j.nom,
          j.categorie ?? "",
          `${v3Arrondi(v3Moyenne(dj.map((d) => d.recovery)))} %`,
          v3Arrondi(v3Moyenne(dj.map((d) => d.hrv))),
          v3Arrondi(v3Moyenne(dj.map((d) => d.rhr))),
          v3DureeHm(v3Moyenne(dj.map((d) => d.sleepMin))),
          v3Arrondi(v3Moyenne(dj.map((d) => d.strain)), 1),
          a.aigue ? String(a.aigue) : "—",
          a.ratio != null ? v3Arrondi(a.ratio, 2) : "—",
          alertes.filter((x) => x.joueurId === j.id).map((x) => V3_PERF_ALERTE_LABEL[x.type]).join(", "),
        ];
      }),
    });
    doc.setFontSize(7);
    doc.text("Les alertes sont une aide à la décision pour le staff et ne constituent pas un diagnostic médical.", 12, 200);
    doc.save(`Rapport Performance CNE ${v3IsoJour(new Date())}.pdf`);
  }

  if (!load.ready) {
    return (
      <div className="perf">
        <h1 className="v3-h1">Performance</h1>
        <p className="v3-field-error">{load.error ?? "Données indisponibles."}</p>
      </div>
    );
  }

  const vuesVisibles = estJoueur ? VUES.filter((v) => v.id === "individuel") : VUES.filter((v) => v.id !== "whoop" || isAdmin || role === "coach");

  return (
    <div className="perf">
      <div className="perf-head">
        <div>
          <h1 className="v3-h1">Performance</h1>
          <p className="v3-lead mb-0">Récupération, sommeil et charge d’entraînement</p>
        </div>
        {load.modeDemo ? <span className="perf-demo-badge">MODE DÉMO</span> : null}
      </div>
      {load.modeDemo ? (
        <p className="perf-demo-banner">
          Mode démonstration actif : les valeurs marquées <strong>DÉMO</strong> sont fictives et séparées des données réelles.
        </p>
      ) : null}

      {vuesVisibles.length > 1 ? (
        <nav className="heb-tabs" aria-label="Sections performance">
          {vuesVisibles.map((v) => (
            <button key={v.id} type="button" data-active={vue === v.id ? "true" : "false"} onClick={() => setVue(v.id)}>
              {v.label}
              {v.id === "alertes" && alertes.length ? <span className="perf-count">{alertes.length}</span> : null}
            </button>
          ))}
        </nav>
      ) : null}

      {/* ---------------- TABLEAU DE BORD ---------------- */}
      {vue === "dashboard" ? (
        <>
          {filtresBar}
          <div className="perf-kpis">
            <div className="heb-kpi heb-kpi-main">
              <span>Joueurs suivis</span>
              <strong>{kpi.suivis}</strong>
            </div>
            <div className="heb-kpi">
              <span>Connectés WHOOP</span>
              <strong>
                {kpi.connectes} / {kpi.suivis}
              </strong>
            </div>
            <div className="heb-kpi">
              <span>Récupération moyenne</span>
              <strong style={{ color: V3_PERF_ZONE_COULEUR[v3PerfZone(kpi.recup)] }}>
                {kpi.recup == null ? "—" : `${v3Arrondi(kpi.recup)} %`}
              </strong>
            </div>
            <div className="heb-kpi">
              <span>Sommeil moyen</span>
              <strong>{v3DureeHm(kpi.sommeil)}</strong>
            </div>
            <div className="heb-kpi">
              <span>Strain moyen (WHOOP)</span>
              <strong>{v3Arrondi(kpi.strain, 1)}</strong>
            </div>
            <div className="heb-kpi">
              <span>Charge staff moy. 7 j</span>
              <strong>{v3Arrondi(kpi.chargeStaff)}</strong>
            </div>
            <div className={`heb-kpi${kpi.attention ? " heb-kpi-due" : ""}`}>
              <span>Attention particulière</span>
              <strong>{kpi.attention}</strong>
            </div>
            <div className="heb-kpi">
              <span>Dernière synchronisation</span>
              <strong className="perf-kpi-small">{quand(derniereSync)}</strong>
            </div>
          </div>

          <div className="perf-legend">
            <span><i style={{ background: V3_PERF_ZONE_COULEUR.vert }} /> 67–100 %</span>
            <span><i style={{ background: V3_PERF_ZONE_COULEUR.jaune }} /> 34–66 %</span>
            <span><i style={{ background: V3_PERF_ZONE_COULEUR.rouge }} /> 0–33 %</span>
            <span><i style={{ background: V3_PERF_ZONE_COULEUR.gris }} /> Indisponible</span>
          </div>

          {joueursFiltres.length === 0 ? <p className="v3-lead">Aucun joueur suivi.</p> : null}
          <div className="perf-grid">
            {joueursFiltres.map((j) => {
              const d = v3PerfDernier(jours, j.id);
              const sj = load.suivi.filter((s) => s.joueurId === j.id).sort((a, b) => b.date.localeCompare(a.date))[0];
              const nbAlertes = alertes.filter((a) => a.joueurId === j.id && a.niveau === "attention").length;
              return (
                <button
                  key={j.id}
                  type="button"
                  className="perf-card"
                  onClick={() => {
                    setJoueurSel(j.id);
                    setVue("individuel");
                  }}
                >
                  <div className="perf-card-top">
                    <Avatar j={j} />
                    <div className="perf-card-nom">
                      <strong>{j.nom}</strong>
                      <small>
                        {j.categorie ?? "—"}
                        {j.coach ? ` · ${j.coach}` : ""}
                      </small>
                      <span className="perf-card-tags">
                        <StatutWhoop cx={cxDe(j.id)} />
                        {nbAlertes ? <span className="perf-pill perf-pill-erreur">⚠ {nbAlertes}</span> : null}
                      </span>
                    </div>
                    <Anneau valeur={d?.recovery ?? null} />
                  </div>
                  <div className="perf-card-metrics">
                    <span><small>HRV</small><b>{d?.hrv != null ? `${v3Arrondi(d.hrv)} ms` : "—"}</b></span>
                    <span><small>Sommeil</small><b>{v3DureeHm(d?.sleepMin)}</b></span>
                    <span><small>Strain</small><b>{v3Arrondi(d?.strain, 1)}</b></span>
                    <span><small>Fatigue</small><b>{sj?.fatigue != null ? `${sj.fatigue}/10` : "—"}</b></span>
                  </div>
                  <div className="perf-card-foot">
                    <SourceTag source={d ? d.source : null} />
                    {d ? <small>au {dateCourte(d.date)}</small> : <small>En attente de connexion WHOOP</small>}
                  </div>
                </button>
              );
            })}
          </div>
        </>
      ) : null}

      {/* ---------------- SUIVI INDIVIDUEL ---------------- */}
      {vue === "individuel" ? (
        joueur ? (
          <>
            <div className="perf-ind-bar">
              {!estJoueur ? (
                <select className="v3-input" value={joueurSel} onChange={(e) => setJoueurSel(e.target.value)}>
                  {load.joueurs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.nom}
                    </option>
                  ))}
                </select>
              ) : null}
              <div className="heb-seg" role="group" aria-label="Période">
                {V3_PERF_PERIODES.map((p) => (
                  <button key={p.id} type="button" data-active={periode === p.id ? "true" : "false"} onClick={() => setPeriode(p.id)}>
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="v3-card perf-ind-head">
              <Avatar j={joueur} size={64} />
              <div className="perf-card-nom">
                <strong className="perf-ind-nom">{joueur.nom}</strong>
                <small>
                  {joueur.categorie ?? "—"}
                  {joueur.coach ? ` · Coach : ${joueur.coach}` : ""}
                  {joueur.mineur ? " · Mineur" : ""}
                </small>
                <span className="perf-card-tags">
                  <StatutWhoop cx={cxDe(joueur.id)} />
                  <small className="perf-muted">Synchro : {quand(cxDe(joueur.id)?.derniereSync ?? null)}</small>
                </span>
              </div>
              <Anneau valeur={dernierJ?.recovery ?? null} size={76} />
              {isAdmin && cxDe(joueur.id)?.statut !== "connecte" ? (
                <button type="button" className="v3-btn v3-btn-primary perf-ind-cta" onClick={() => setVue("whoop")}>
                  Connecter WHOOP
                </button>
              ) : null}
            </div>

            <div className="perf-section-title">
              <h2>Indicateurs WHOOP</h2>
              <SourceTag source={dernierJ ? dernierJ.source : null} />
              {dernierJ ? <small className="perf-muted">dernière donnée : {dateCourte(dernierJ.date)}</small> : null}
            </div>
            <div className="perf-tiles">
              {tuile("Récupération", "recovery", (v) => (v == null ? "—" : `${v3Arrondi(v)} %`), "recovery")}
              {tuile("HRV", "hrv", (v) => (v == null ? "—" : `${v3Arrondi(v)} ms`), "hrv")}
              {tuile("FC au repos", "rhr", (v) => (v == null ? "—" : `${v3Arrondi(v)} bpm`), "rhr", true)}
              {tuile("Durée du sommeil", "sleepMin", (v) => v3DureeHm(v), "sleepMin")}
              {tuile("Performance du sommeil", "sleepPerf", (v) => (v == null ? "—" : `${v3Arrondi(v)} %`))}
              {tuile("Dette de sommeil", "sleepDebtMin", (v) => v3DureeHm(v))}
              {tuile("Strain WHOOP", "strain", (v) => v3Arrondi(v, 1), "strain")}
              {tuile("Fréquence respiratoire", "respRate", (v) => (v == null ? "—" : `${v3Arrondi(v, 1)} /min`), "respRate")}
              {tuile("SpO₂", "spo2", (v) => (v == null ? "—" : `${v3Arrondi(v, 1)} %`))}
              {tuile("Température cutanée", "skinTemp", (v) => (v == null ? "—" : `${v3Arrondi(v, 1)} °C`))}
              {tuile("Calories estimées", "calories", (v) => (v == null ? "—" : `${v3Arrondi(v)} kcal`))}
            </div>

            {serie.length ? (
              <div className="perf-charts">
                <div className="v3-card perf-chart">
                  <h3>Récupération</h3>
                  <ResponsiveContainer width="100%" height={190}>
                    <BarChart data={serie}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="date" fontSize={10} />
                      <YAxis domain={[0, 100]} fontSize={10} width={28} />
                      <Tooltip formatter={(v) => `${v} %`} />
                      <Bar dataKey="recup" name="Récupération" radius={[4, 4, 0, 0]}>
                        {serie.map((s, i) => (
                          <Cell key={i} fill={V3_PERF_ZONE_COULEUR[v3PerfZone(s.recup)]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="v3-card perf-chart">
                  <h3>HRV & FC au repos</h3>
                  <ResponsiveContainer width="100%" height={190}>
                    <LineChart data={serie}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="date" fontSize={10} />
                      <YAxis yAxisId="l" fontSize={10} width={28} />
                      <YAxis yAxisId="r" orientation="right" fontSize={10} width={28} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line yAxisId="l" type="monotone" dataKey="hrv" name="HRV (ms)" stroke="#006233" dot={false} strokeWidth={2} />
                      <Line yAxisId="r" type="monotone" dataKey="rhr" name="FC repos" stroke="#c1272d" dot={false} strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="v3-card perf-chart">
                  <h3>Sommeil</h3>
                  <ResponsiveContainer width="100%" height={190}>
                    <BarChart data={serie}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="date" fontSize={10} />
                      <YAxis fontSize={10} width={28} />
                      <Tooltip formatter={(v) => `${v} h`} />
                      <Bar dataKey="sommeil" name="Heures" fill="#2563eb" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="v3-card perf-chart">
                  <h3>Strain WHOOP & charge staff</h3>
                  <ResponsiveContainer width="100%" height={190}>
                    <LineChart data={serieCharge}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="date" fontSize={10} />
                      <YAxis yAxisId="l" domain={[0, 21]} fontSize={10} width={28} />
                      <YAxis yAxisId="r" orientation="right" fontSize={10} width={34} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line yAxisId="l" type="monotone" dataKey="strain" name="Strain" stroke="#7c3aed" dot={false} strokeWidth={2} />
                      <Line yAxisId="r" type="monotone" dataKey="charge" name="Charge (durée×RPE)" stroke="#f59e0b" strokeWidth={2} connectNulls />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ) : (
              <p className="perf-empty">Données WHOOP indisponibles sur cette période — en attente de connexion du bracelet.</p>
            )}

            <div className="perf-section-title">
              <h2>Activités enregistrées</h2>
              <SourceTag source={actJ[0]?.source ?? null} />
            </div>
            {actJ.length ? (
              <ul className="perf-list">
                {actJ.slice(0, 15).map((a) => (
                  <li key={a.id}>
                    <span>{dateCourte(a.debut.slice(0, 10))}</span>
                    <strong>{a.sport ?? "Activité"}</strong>
                    <span>Strain {v3Arrondi(a.strain, 1)}</span>
                    <span>{a.calories != null ? `${a.calories} kcal` : "—"}</span>
                    <span>{a.fcMoy != null ? `${a.fcMoy} bpm moy.` : ""}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="perf-empty">Aucune activité sur la période.</p>
            )}

            <div className="perf-section-title">
              <h2>Suivi du staff</h2>
              <SourceTag source="staff" />
              {canSaisir ? (
                <button type="button" className="v3-btn v3-btn-primary perf-ml-auto" onClick={() => setForm(SUIVI_VIDE(joueur.id))}>
                  + Saisie
                </button>
              ) : null}
            </div>
            {(() => {
              const a = v3PerfAcwr(load.suivi, joueur.id);
              const dernierPoids = suiviJ.find((s) => s.poidsKg != null)?.poidsKg ?? null;
              return (
                <div className="perf-tiles perf-tiles-staff">
                  <div className="perf-tile">
                    <span className="perf-tile-label">Charge 7 j (aiguë)</span>
                    <strong>{a.aigue || "—"}</strong>
                    <small>durée × RPE</small>
                  </div>
                  <div className="perf-tile">
                    <span className="perf-tile-label">Charge habituelle / sem.</span>
                    <strong>{a.chronique ? v3Arrondi(a.chronique) : "—"}</strong>
                    <small>moyenne 28 j</small>
                  </div>
                  <div className="perf-tile">
                    <span className="perf-tile-label">Ratio aigu / chronique</span>
                    <strong className={a.ratio != null && a.ratio > load.seuils.acwr_max ? "perf-down" : ""}>
                      {a.ratio != null ? v3Arrondi(a.ratio, 2) : "—"}
                    </strong>
                    <small>repère : 0,8 – {v3Arrondi(load.seuils.acwr_max, 1)}</small>
                  </div>
                  <div className="perf-tile">
                    <span className="perf-tile-label">Poids</span>
                    <strong>{dernierPoids != null ? `${v3Arrondi(dernierPoids, 1)} kg` : "—"}</strong>
                    <small>dernière pesée</small>
                  </div>
                </div>
              );
            })()}
            {suiviJ.length ? (
              <div className="perf-suivi-list">
                {suiviJ.slice(0, 20).map((s) => (
                  <div key={s.id} className="v3-card perf-suivi">
                    <div className="perf-suivi-head">
                      <strong>{dateCourte(s.date)}</strong>
                      {s.dureeMin != null || s.rpe != null ? (
                        <span>
                          {s.dureeMin ?? "—"} min · RPE {s.rpe ?? "—"} · <b>charge {s.charge ?? 0}</b>
                        </span>
                      ) : null}
                      {canSaisir ? (
                        <button
                          type="button"
                          className="perf-del"
                          aria-label="Supprimer"
                          onClick={() => {
                            if (window.confirm("Supprimer cette saisie ?")) {
                              void lancer(`del-${s.id}`, () => deleteSuiviAction(s.id), "Saisie supprimée.");
                            }
                          }}
                        >
                          ×
                        </button>
                      ) : null}
                    </div>
                    <div className="perf-chips">
                      {s.poidsKg != null ? <span>Poids {v3Arrondi(s.poidsKg, 1)} kg</span> : null}
                      {s.fatigue != null ? <span className={s.fatigue >= load.seuils.fatigue_haute ? "is-warn" : ""}>Fatigue {s.fatigue}/10</span> : null}
                      {s.sommeilRessenti != null ? <span>Sommeil ressenti {s.sommeilRessenti}/10</span> : null}
                      {s.douleurs != null ? <span>Douleurs {s.douleurs}/10{s.douleursZone ? ` (${s.douleursZone})` : ""}</span> : null}
                      {s.motivation != null ? <span>Motivation {s.motivation}/10</span> : null}
                    </div>
                    {s.observations ? <p className="perf-obs"><b>Observations :</b> {s.observations}</p> : null}
                    {s.recommandations ? <p className="perf-obs"><b>Recommandations :</b> {s.recommandations}</p> : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="perf-empty">Aucune saisie du staff pour ce joueur.</p>
            )}
          </>
        ) : (
          <p className="perf-empty">
            {estJoueur ? "Ta fiche n’est pas encore reliée au suivi de performance. Contacte le staff." : "Aucun joueur suivi."}
          </p>
        )
      ) : null}

      {/* ---------------- SOMMEIL & RÉCUPÉRATION ---------------- */}
      {vue === "sommeil" ? (
        <>
          {filtresBar}
          <div className="perf-table-wrap">
            <table className="perf-table">
              <thead>
                <tr>
                  <th>Joueur</th>
                  <th>Récup.</th>
                  <th>HRV</th>
                  <th>FC repos</th>
                  <th>Sommeil</th>
                  <th>Perf.</th>
                  <th>Dette</th>
                  <th>Moy. récup.</th>
                  <th>Moy. sommeil</th>
                </tr>
              </thead>
              <tbody>
                {joueursFiltres.map((j) => {
                  const d = v3PerfDernier(jours, j.id);
                  const dj = joursPeriode.filter((x) => x.joueurId === j.id);
                  const moyR = v3Moyenne(dj.map((x) => x.recovery));
                  return (
                    <tr key={j.id} onClick={() => { setJoueurSel(j.id); setVue("individuel"); }}>
                      <td className="perf-td-nom">{j.nom}</td>
                      <td>
                        <span className="perf-dot" style={{ background: V3_PERF_ZONE_COULEUR[v3PerfZone(d?.recovery)] }} />
                        {d?.recovery != null ? `${d.recovery} %` : "—"}
                      </td>
                      <td>{d?.hrv != null ? v3Arrondi(d.hrv) : "—"}</td>
                      <td>{d?.rhr ?? "—"}</td>
                      <td>{v3DureeHm(d?.sleepMin)}</td>
                      <td>{d?.sleepPerf != null ? `${d.sleepPerf} %` : "—"}</td>
                      <td>{v3DureeHm(d?.sleepDebtMin)}</td>
                      <td style={{ color: V3_PERF_ZONE_COULEUR[v3PerfZone(moyR)] }}>{moyR != null ? `${v3Arrondi(moyR)} %` : "—"}</td>
                      <td>{v3DureeHm(v3Moyenne(dj.map((x) => x.sleepMin)))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {/* ---------------- CHARGE ---------------- */}
      {vue === "charge" ? (
        <>
          {filtresBar}
          <p className="v3-lead">
            Charge staff = durée (min) × RPE ressenti (1-10). Ratio aigu/chronique = charge des 7 derniers jours ÷ moyenne hebdomadaire sur 28 jours.
          </p>
          <div className="perf-table-wrap">
            <table className="perf-table">
              <thead>
                <tr>
                  <th>Joueur</th>
                  <th>Strain moy.</th>
                  <th>Strain max</th>
                  <th>Séances saisies</th>
                  <th>Durée totale</th>
                  <th>RPE moy.</th>
                  <th>Charge 7 j</th>
                  <th>Habituelle</th>
                  <th>Ratio A/C</th>
                </tr>
              </thead>
              <tbody>
                {joueursFiltres.map((j) => {
                  const dj = joursPeriode.filter((x) => x.joueurId === j.id);
                  const sj = load.suivi.filter((s) => s.joueurId === j.id && s.date >= debut && (s.dureeMin != null || s.rpe != null));
                  const a = v3PerfAcwr(load.suivi, j.id);
                  const strains = dj.map((x) => x.strain).filter((x): x is number => x != null);
                  return (
                    <tr key={j.id} onClick={() => { setJoueurSel(j.id); setVue("individuel"); }}>
                      <td className="perf-td-nom">{j.nom}</td>
                      <td>{v3Arrondi(v3Moyenne(strains), 1)}</td>
                      <td>{strains.length ? v3Arrondi(Math.max(...strains), 1) : "—"}</td>
                      <td>{sj.length}</td>
                      <td>{v3DureeHm(sj.reduce((t, s) => t + (s.dureeMin ?? 0), 0) || null)}</td>
                      <td>{v3Arrondi(v3Moyenne(sj.map((s) => s.rpe)), 1)}</td>
                      <td>{a.aigue || "—"}</td>
                      <td>{a.chronique ? v3Arrondi(a.chronique) : "—"}</td>
                      <td className={a.ratio != null && a.ratio > load.seuils.acwr_max ? "perf-down" : ""}>
                        {a.ratio != null ? v3Arrondi(a.ratio, 2) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {/* ---------------- ALERTES ---------------- */}
      {vue === "alertes" ? (
        <>
          <p className="perf-disclaimer">
            Ces alertes sont une aide à la décision pour le staff. Elles ne constituent pas un diagnostic médical.
          </p>
          {alertes.length === 0 ? <p className="perf-empty">Aucune alerte en cours.</p> : null}
          <div className="perf-alertes">
            {alertes.map((a, i) => {
              const j = load.joueurs.find((x) => x.id === a.joueurId);
              if (!j) return null;
              return (
                <button
                  key={`${a.joueurId}-${a.type}-${i}`}
                  type="button"
                  className={`v3-card perf-alerte perf-alerte-${a.niveau}`}
                  onClick={() => { setJoueurSel(j.id); setVue("individuel"); }}
                >
                  <Avatar j={j} size={36} />
                  <span className="perf-card-nom">
                    <strong>{j.nom}</strong>
                    <small>
                      {V3_PERF_ALERTE_LABEL[a.type]} — {a.message}
                      {a.date ? ` (${dateCourte(a.date)})` : ""}
                    </small>
                  </span>
                </button>
              );
            })}
          </div>
          <details className="v3-card perf-seuils">
            <summary>Seuils utilisés</summary>
            <ul>
              <li>Récupération faible : &lt; {load.seuils.recup_faible} %</li>
              <li>Sommeil insuffisant : &lt; {load.seuils.sommeil_min_h} h</li>
              <li>Fatigue accumulée (saisie staff) : ≥ {load.seuils.fatigue_haute}/10</li>
              <li>HRV : baisse &gt; {load.seuils.hrv_baisse_pct} % vs moyenne 28 j</li>
              <li>FC de repos : hausse &gt; {load.seuils.rhr_hausse_pct} % vs moyenne 28 j</li>
              <li>Strain élevé : ≥ {load.seuils.strain_eleve}</li>
              <li>Ratio aigu/chronique : &gt; {load.seuils.acwr_max}</li>
              <li>Absence de synchronisation : &gt; {load.seuils.sync_max_h} h</li>
            </ul>
          </details>
        </>
      ) : null}

      {/* ---------------- RAPPORTS ---------------- */}
      {vue === "rapports" ? (
        <>
          {filtresBar}
          <div className="perf-reports">
            <div className="v3-card perf-report">
              <h3>Rapport général du Centre National</h3>
              <p className="v3-lead">Tous les joueurs filtrés, période sélectionnée, aux couleurs FRMT.</p>
              <div className="perf-actions">
                <button type="button" className="v3-btn v3-btn-primary" onClick={() => void exporterPdf()}>
                  PDF
                </button>
                <button type="button" className="v3-btn v3-btn-ghost" onClick={() => void exporterExcel()}>
                  Excel
                </button>
              </div>
            </div>
            <div className="v3-card perf-report is-soon">
              <h3>Rapports quotidien, hebdomadaire et mensuel individuels</h3>
              <p className="v3-lead">Phase 2 — génération automatique dès que les bracelets seront connectés.</p>
            </div>
            <div className="v3-card perf-report is-soon">
              <h3>Bilan par stage ou compétition</h3>
              <p className="v3-lead">Phase 2 — croisement avec Stages, Compétitions, Déplacements et Planning.</p>
            </div>
          </div>
        </>
      ) : null}

      {/* ---------------- CONNEXIONS WHOOP ---------------- */}
      {vue === "whoop" ? (
        <>
          <div className="v3-card perf-config">
            <div className="perf-section-title">
              <h2>Configuration de l’API WHOOP v2</h2>
              <span className={`perf-pill ${load.whoopConfigure ? "perf-pill-connecte" : "perf-pill-non_connecte"}`}>
                {load.whoopConfigure ? "Identifiants configurés" : "Identifiants à renseigner"}
              </span>
            </div>
            <p className="v3-lead">
              Les identifiants (Client ID et Client Secret) sont stockés uniquement côté serveur, dans les variables Vercel
              <code> WHOOP_CLIENT_ID</code> et <code>WHOOP_CLIENT_SECRET</code>. Les jetons des joueurs sont chiffrés.
            </p>
            <label className="v3-label">
              Redirect URI (à déclarer dans le WHOOP Developer Dashboard)
              <span className="perf-copy">
                <code>{load.redirectUri}</code>
                <button type="button" className="v3-btn v3-btn-ghost" onClick={() => void navigator.clipboard.writeText(load.redirectUri).then(() => notifier("Copié."))}>
                  Copier
                </button>
              </span>
            </label>
            <label className="v3-label">
              URL des webhooks (v2)
              <span className="perf-copy">
                <code>{load.webhookUrl}</code>
                <button type="button" className="v3-btn v3-btn-ghost" onClick={() => void navigator.clipboard.writeText(load.webhookUrl).then(() => notifier("Copié."))}>
                  Copier
                </button>
              </span>
            </label>
            {isAdmin ? (
              <div className="perf-actions">
                <button
                  type="button"
                  className="v3-btn v3-btn-ghost"
                  disabled={busy === "syncall" || !load.whoopConfigure}
                  onClick={() => void lancer("syncall", () => syncWhoopAction(null), "Synchronisation terminée.")}
                >
                  {busy === "syncall" ? "Synchronisation…" : "Synchroniser tous les joueurs"}
                </button>
                <label className="v3-check">
                  <input
                    type="checkbox"
                    checked={load.modeDemo}
                    disabled={busy === "demo"}
                    onChange={(e) =>
                      void lancer(
                        "demo",
                        () => modeDemoAction(e.target.checked),
                        e.target.checked ? "Mode démo activé (données fictives)." : "Mode démo désactivé, données fictives supprimées.",
                      )
                    }
                  />
                  Mode démonstration (données fictives, clairement marquées)
                </label>
              </div>
            ) : null}
          </div>

          {lien ? (
            <div className="v3-card perf-lien">
              <strong>Lien de connexion pour {load.joueurs.find((j) => j.id === lien.joueurId)?.nom}</strong>
              <p className="v3-lead">
                Envoie ce lien au joueur : il l’ouvre sur son téléphone, se connecte à son compte WHOOP et autorise l’accès. Valable 24 h.
              </p>
              <code className="perf-url">{lien.url}</code>
              <div className="perf-actions">
                <button type="button" className="v3-btn v3-btn-primary" onClick={() => void navigator.clipboard.writeText(lien.url).then(() => notifier("Lien copié."))}>
                  Copier le lien
                </button>
                <a className="v3-btn v3-btn-ghost" href={lien.url} target="_blank" rel="noreferrer">
                  Ouvrir ici
                </a>
                <button type="button" className="v3-btn v3-btn-ghost" onClick={() => setLien(null)}>
                  Fermer
                </button>
              </div>
            </div>
          ) : null}

          <div className="perf-cx-list">
            {load.joueurs.map((j) => {
              const cx = cxDe(j.id);
              const consent = Boolean(cx?.consentementAt);
              return (
                <div key={j.id} className="v3-card perf-cx">
                  <div className="perf-card-top">
                    <Avatar j={j} size={40} />
                    <div className="perf-card-nom">
                      <strong>{j.nom}</strong>
                      <small>
                        {j.categorie ?? "—"}
                        {j.mineur ? " · Mineur" : ""} · Synchro : {quand(cx?.derniereSync ?? null)}
                      </small>
                    </div>
                    <StatutWhoop cx={cx} />
                  </div>
                  {cx?.derniereErreur ? <p className="v3-field-error">{cx.derniereErreur}</p> : null}
                  {isAdmin ? (
                    <>
                      <div className="perf-consent">
                        <label className="v3-check">
                          <input
                            type="checkbox"
                            checked={consent}
                            onChange={(e) =>
                              void lancer(`c-${j.id}`, () => consentementAction(j.id, e.target.checked, cx?.autorisationParentale ?? false), "Consentement mis à jour.")
                            }
                          />
                          Consentement du joueur recueilli
                        </label>
                        {j.mineur ? (
                          <label className="v3-check">
                            <input
                              type="checkbox"
                              checked={cx?.autorisationParentale ?? false}
                              onChange={(e) =>
                                void lancer(`p-${j.id}`, () => consentementAction(j.id, consent, e.target.checked), "Autorisation parentale mise à jour.")
                              }
                            />
                            Autorisation parentale (mineur)
                          </label>
                        ) : null}
                      </div>
                      <div className="perf-actions">
                        {cx?.statut === "connecte" ? (
                          <>
                            <button
                              type="button"
                              className="v3-btn v3-btn-primary"
                              disabled={busy === `s-${j.id}`}
                              onClick={() => void lancer(`s-${j.id}`, () => syncWhoopAction(j.id), "Synchronisé.")}
                            >
                              {busy === `s-${j.id}` ? "…" : "Synchroniser"}
                            </button>
                            <button
                              type="button"
                              className="v3-btn v3-btn-ghost"
                              disabled={busy === `h-${j.id}`}
                              onClick={() => void lancer(`h-${j.id}`, () => syncWhoopAction(j.id, true), "Historique importé.")}
                            >
                              Importer l’historique
                            </button>
                            <button
                              type="button"
                              className="v3-btn v3-btn-ghost perf-danger"
                              onClick={() => {
                                if (window.confirm(`Déconnecter WHOOP pour ${j.nom} ? Les jetons d’accès seront supprimés.`)) {
                                  void lancer(`d-${j.id}`, () => deconnecterWhoopAction(j.id), "WHOOP déconnecté.");
                                }
                              }}
                            >
                              Déconnecter
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="v3-btn v3-btn-primary"
                              disabled={busy === `l-${j.id}`}
                              onClick={async () => {
                                const r = await lancer(`l-${j.id}`, () => lienWhoopAction(j.id), "Lien généré.");
                                if (r.ok && r.url) setLien({ joueurId: j.id, url: r.url });
                              }}
                            >
                              Connecter WHOOP
                            </button>
                            <button
                              type="button"
                              className="v3-btn v3-btn-ghost"
                              onClick={() => {
                                if (window.confirm(`Retirer ${j.nom} du suivi de performance ?`)) {
                                  void lancer(`r-${j.id}`, () => retirerDuSuiviAction(j.id), "Retiré du suivi.");
                                }
                              }}
                            >
                              Retirer du suivi
                            </button>
                          </>
                        )}
                      </div>
                    </>
                  ) : null}
                </div>
              );
            })}
          </div>

          {isAdmin && load.autresJoueurs.length ? (
            <div className="v3-card perf-ajout">
              <strong>Ajouter un joueur au suivi</strong>
              <div className="perf-actions">
                <select className="v3-input" value={ajoutId} onChange={(e) => setAjoutId(e.target.value)}>
                  <option value="">Choisir un joueur…</option>
                  {load.autresJoueurs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.nom}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="v3-btn v3-btn-primary"
                  disabled={!ajoutId}
                  onClick={() => void lancer("add", () => ajouterAuSuiviAction(ajoutId), "Joueur ajouté au suivi.").then(() => setAjoutId(""))}
                >
                  Ajouter
                </button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}

      {/* ---------------- FORMULAIRE SAISIE STAFF ---------------- */}
      {form ? (
        <div className="v3-panel-backdrop" role="dialog" aria-modal="true" onClick={() => setForm(null)}>
          <form
            className="v3-panel"
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await lancer("suivi", () => saveSuiviAction(form), "Saisie enregistrée.");
              if (r.ok) setForm(null);
            }}
          >
            <div className="v3-modal-head">
              <h2 className="v3-h1">Saisie staff — {load.joueurs.find((j) => j.id === form.joueurId)?.nom}</h2>
              <button type="button" className="v3-btn v3-btn-ghost" onClick={() => setForm(null)}>
                Fermer
              </button>
            </div>
            <label className="v3-label">
              Date
              <input className="v3-input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required />
            </label>
            <div className="v3-row">
              <label className="v3-label">
                Durée séance (min)
                <input className="v3-input" inputMode="numeric" value={form.dureeMin} onChange={(e) => setForm({ ...form, dureeMin: e.target.value })} />
              </label>
              <label className="v3-label">
                RPE (1-10)
                <select className="v3-input" value={form.rpe} onChange={(e) => setForm({ ...form, rpe: e.target.value })}>
                  <option value="">—</option>
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {form.dureeMin && form.rpe ? (
              <p className="perf-charge-calc">Charge calculée : <strong>{Number(form.dureeMin) * Number(form.rpe)}</strong></p>
            ) : null}
            {(
              [
                ["fatigue", "Fatigue ressentie (1-10)", 1],
                ["sommeilRessenti", "Qualité du sommeil ressentie (1-10)", 1],
                ["douleurs", "Douleurs musculaires (0-10)", 0],
                ["motivation", "Motivation (1-10)", 1],
              ] as const
            ).map(([cle, label, min]) => (
              <div key={cle} className="v3-label">
                {label}
                <div className="perf-scale">
                  {Array.from({ length: 11 - min }, (_, i) => i + min).map((n) => (
                    <button
                      key={n}
                      type="button"
                      data-active={form[cle] === String(n) ? "true" : "false"}
                      onClick={() => setForm({ ...form, [cle]: form[cle] === String(n) ? "" : String(n) })}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {form.douleurs && Number(form.douleurs) > 0 ? (
              <label className="v3-label">
                Zone des douleurs
                <input className="v3-input" value={form.douleursZone} onChange={(e) => setForm({ ...form, douleursZone: e.target.value })} placeholder="Ex. épaule droite, ischios" />
              </label>
            ) : null}
            <label className="v3-label">
              Poids (kg)
              <input className="v3-input" inputMode="decimal" value={form.poidsKg} onChange={(e) => setForm({ ...form, poidsKg: e.target.value })} />
            </label>
            <label className="v3-label">
              Observations du staff
              <textarea className="v3-input v3-textarea" value={form.observations} onChange={(e) => setForm({ ...form, observations: e.target.value })} />
            </label>
            <label className="v3-label">
              Recommandations pour les prochaines séances
              <textarea className="v3-input v3-textarea" value={form.recommandations} onChange={(e) => setForm({ ...form, recommandations: e.target.value })} />
            </label>
            <div className="v3-panel-actions">
              <button type="submit" className="v3-btn v3-btn-primary" disabled={busy === "suivi"}>
                {busy === "suivi" ? "Enregistrement…" : "Enregistrer"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {toast ? <div className="perf-toast">{toast}</div> : null}
    </div>
  );
}
