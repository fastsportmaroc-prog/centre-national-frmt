"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { v3NavFromAcces } from "@/v3/lib/nav";
import {
  V3_ACTION_LABELS,
  V3_MODULES,
  V3_PERIMETRES,
  V3_PERM_TOTALE,
  V3_PERM_VIDE,
  v3PeutClient,
  type V3Action,
  type V3Module,
  type V3Perimetre,
  type V3Permission,
} from "@/v3/lib/modules";
import {
  actifAction,
  appliquerProfilAction,
  creerCompteAction,
  enregistrerPermissionsAction,
  enregistrerProfilAction,
  infosCompteAction,
  motDePasseAction,
  notifAction,
  supprimerProfilAction,
} from "@/v3/lib/permissions-actions";
import {
  V3_ROLE_BASE,
  type V3CompteAdmin,
  type V3PermAdminLoad,
  type V3PermMap,
  type V3PermResult,
  type V3ProfilAdmin,
  type V3RoleBase,
} from "@/v3/lib/permissions-types";

/* ------------------------------ Style ------------------------------ */
const VERT = "#006233";
const ROUGE = "#C1272D";
const MUTED = "#6b7280";
const LINE = "#e7ebe9";
const card: React.CSSProperties = { background: "#fff", border: `1px solid ${LINE}`, borderRadius: 12, padding: 12 };
const titre: React.CSSProperties = { margin: "0 0 8px", fontSize: 12, fontWeight: 800, letterSpacing: ".04em", textTransform: "uppercase", color: MUTED };
const ACTIONS: V3Action[] = ["voir", "ajouter", "modifier", "supprimer", "exporter"];
const COURT: Record<V3Action, string> = { voir: "Consulter", ajouter: "Ajouter", modifier: "Modifier", supprimer: "Supprimer", exporter: "Exporter" };
const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Casablanca" }) : "jamais";

function genererMotDePasse(): string {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const buf = new Uint32Array(10);
  crypto.getRandomValues(buf);
  return `Cne-${[...buf].map((n) => a[n % a.length]).join("")}`;
}

const nbRubriques = (perms: V3PermMap, proprietaire = false) =>
  V3_MODULES.filter((m) => !m.parent && !m.bientot && (proprietaire || v3PeutClient({ proprietaire: false, perms }, m.code, "acces"))).length;

/* ---------------------------- Petits composants ---------------------------- */
function Feuille({ titre: t, sous, onClose, children, pied }: { titre: string; sous?: string; onClose: () => void; children: React.ReactNode; pied?: React.ReactNode }) {
  return (
    <div className="v3-panel-backdrop" onClick={onClose}>
      <div className="v3-sheet" style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: "min(92dvh, 92vh)", padding: 0, overflow: "hidden" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "14px 14px 0" }}>
          <div style={{ minWidth: 0 }}>
            <p className="v3-h1" style={{ margin: 0, fontSize: 18, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t}</p>
            {sous ? <p style={{ margin: 0, fontSize: 12, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sous}</p> : null}
          </div>
          <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={onClose}>Fermer</button>
        </div>
        <div style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", overscrollBehavior: "contain", padding: "0 14px 8px", display: "grid", gap: 12, alignContent: "start" }}>{children}</div>
        {pied ? <div style={{ flex: "0 0 auto", borderTop: `1px solid ${LINE}`, padding: 10, background: "#fff" }}>{pied}</div> : null}
      </div>
    </div>
  );
}

function Switch({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      style={{ width: 42, height: 24, borderRadius: 99, border: 0, background: on ? VERT : "#d1d5db", position: "relative", flex: "0 0 auto", opacity: disabled ? 0.5 : 1, cursor: disabled ? "default" : "pointer" }}>
      <span style={{ position: "absolute", top: 3, left: on ? 21 : 3, width: 18, height: 18, borderRadius: 99, background: "#fff", transition: "left .15s", boxShadow: "0 1px 2px rgba(0,0,0,.2)" }} />
    </button>
  );
}

function Ligne({ label, sub, children }: { label: string; sub?: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, border: `1px solid ${LINE}`, borderRadius: 10, padding: "8px 10px" }}>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: "block", fontWeight: 700, fontSize: 13.5 }}>{label}</span>
        {sub ? <span style={{ display: "block", fontSize: 11.5, color: MUTED }}>{sub}</span> : null}
      </span>
      {children}
    </div>
  );
}

function Message({ r }: { r: V3PermResult | null }) {
  if (!r) return null;
  return (
    <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: r.ok ? VERT : ROUGE, background: r.ok ? "#eef7f1" : "#fdeeee", borderRadius: 8, padding: "6px 10px" }}>
      {r.ok ? r.message ?? "Enregistré." : r.error}
    </p>
  );
}

function Avatar({ c, size = 38 }: { c: { nom: string | null; email: string; photo: string | null }; size?: number }) {
  const ini = (c.nom ?? c.email).split(/\s+/).map((x) => x.charAt(0)).slice(0, 2).join("").toUpperCase();
  return c.photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={c.photo} alt="" width={size} height={size} style={{ width: size, height: size, borderRadius: 99, objectFit: "cover", flex: "0 0 auto" }} />
  ) : (
    <span style={{ width: size, height: size, borderRadius: 99, background: "#e7f3ec", color: VERT, display: "grid", placeItems: "center", fontWeight: 800, fontSize: size * 0.36, flex: "0 0 auto" }}>{ini}</span>
  );
}

function Sensible({ m }: { m: V3Module }) {
  if (m.sensible === "medical") return <span style={{ background: "#fdecec", color: "#b91c1c", borderRadius: 6, padding: "0 6px", fontSize: 10.5, fontWeight: 800 }}>🔒 Médical</span>;
  if (m.sensible === "financier") return <span style={{ background: "#fff4e5", color: "#b45309", borderRadius: 6, padding: "0 6px", fontSize: 10.5, fontWeight: 800 }}>💰 Financier</span>;
  return null;
}

/* ------------------------------ Matrice ------------------------------ */
function Matrice({ perms, onChange, disabled }: { perms: V3PermMap; onChange: (p: V3PermMap) => void; disabled?: boolean }) {
  const parents = V3_MODULES.filter((m) => !m.parent);
  const [ouverts, setOuverts] = useState<Set<string>>(new Set());
  const set = (code: string, p: V3Permission | null) => {
    const n = { ...perms };
    if (p && p.acces) n[code] = p;
    else delete n[code];
    onChange(n);
  };
  const ligne = (m: V3Module, enfant: boolean) => {
    const p = perms[m.code];
    const on = Boolean(p?.acces);
    const parentOff = enfant && !perms[m.parent!]?.acces;
    return (
      <div key={m.code} style={{ padding: "9px 0", borderTop: enfant ? `1px dashed ${LINE}` : undefined, marginLeft: enfant ? 18 : 0, opacity: parentOff ? 0.45 : 1 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: enfant ? 15 : 18, width: 24, textAlign: "center" }}>{m.emoji}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <strong style={{ fontSize: enfant ? 13 : 14 }}>{m.libelle}</strong>
              <Sensible m={m} />
              {m.bientot ? <span style={{ background: "#eef2ff", color: "#4338ca", borderRadius: 6, padding: "0 6px", fontSize: 10.5, fontWeight: 700 }}>À venir</span> : null}
            </span>
            <span style={{ display: "block", fontSize: 11.5, color: MUTED }}>{m.description}</span>
          </span>
          <Switch on={on} disabled={disabled || parentOff} label={`Accès ${m.libelle}`}
            onChange={(v) => set(m.code, v ? { ...V3_PERM_VIDE, acces: true, voir: true, perimetre: p?.perimetre ?? (m.perimetre ? "tout" : "tout") } : null)} />
        </div>
        {on && !parentOff ? (
          <div style={{ display: "grid", gap: 6, marginTop: 7, marginLeft: 32 }}>
            {m.actions.length > 1 ? (
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                {ACTIONS.filter((a) => m.actions.includes(a)).map((a) => {
                  const actif = Boolean(p?.[a]);
                  return (
                    <button key={a} type="button" disabled={disabled} title={V3_ACTION_LABELS[a]}
                      onClick={() => {
                        const n = { ...(p ?? V3_PERM_VIDE), acces: true, [a]: !actif } as V3Permission;
                        if (a !== "voir" && !actif) n.voir = true;
                        if (a === "voir" && actif) { n.ajouter = false; n.modifier = false; n.supprimer = false; n.exporter = false; }
                        set(m.code, n);
                      }}
                      style={{ border: `1px solid ${actif ? VERT : LINE}`, background: actif ? "#e7f3ec" : "#fff", color: actif ? VERT : MUTED, borderRadius: 99, padding: "3px 10px", fontSize: 12, fontWeight: 700 }}>
                      {actif ? "✓ " : ""}{COURT[a]}
                    </button>
                  );
                })}
              </div>
            ) : null}
            {m.perimetre ? (
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: MUTED }}>
                Données :
                <select className="v3-input" disabled={disabled} style={{ minHeight: 30, padding: "2px 6px", fontSize: 12.5, width: "auto" }}
                  value={p?.perimetre ?? "tout"} onChange={(e) => set(m.code, { ...(p ?? V3_PERM_VIDE), acces: true, perimetre: e.target.value as V3Perimetre })}>
                  {V3_PERIMETRES.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
                </select>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8 }}>
      {parents.map((m) => {
        const enfants = V3_MODULES.filter((x) => x.parent === m.code);
        const ouvert = ouverts.has(m.code);
        return (
          <section key={m.code} style={{ ...card, padding: "2px 12px" }}>
            {ligne(m, false)}
            {enfants.length && perms[m.code]?.acces ? (
              <>
                <button type="button" onClick={() => setOuverts((s) => { const n = new Set(s); if (n.has(m.code)) n.delete(m.code); else n.add(m.code); return n; })}
                  style={{ border: 0, background: "none", color: VERT, fontSize: 12, fontWeight: 700, padding: "0 0 8px 32px" }}>
                  {ouvert ? "▾" : "▸"} {enfants.length} sous-rubrique{enfants.length > 1 ? "s" : ""} ({enfants.filter((e) => perms[e.code]?.acces).length} active{enfants.filter((e) => perms[e.code]?.acces).length > 1 ? "s" : ""})
                </button>
                {ouvert ? enfants.map((e) => ligne(e, true)) : null}
              </>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

/* ------------------------------ Aperçu ------------------------------ */
function Apercu({ perms, nom }: { perms: V3PermMap; nom: string }) {
  const acces = { proprietaire: false, perms };
  const nav = v3NavFromAcces(acces);
  const visibles = V3_MODULES.filter((m) => !m.bientot && v3PeutClient(acces, m.code, "acces"));
  return (
    <div style={{ display: "grid", justifyItems: "center", gap: 10 }}>
      <div style={{ width: 270, border: "8px solid #111827", borderRadius: 30, overflow: "hidden", background: "#f6f8f7", boxShadow: "0 8px 24px rgba(0,0,0,.15)" }}>
        <div style={{ background: VERT, color: "#fff", padding: "14px 12px 10px" }}>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 800 }}>{nom}</p>
          <p style={{ margin: 0, fontSize: 10.5, opacity: 0.85 }}>Centre National — CNE Planning</p>
        </div>
        <div style={{ padding: 10, display: "grid", gap: 6, minHeight: 230, alignContent: "start" }}>
          {visibles.length ? visibles.map((m) => {
            const p = perms[m.code];
            const acts = ACTIONS.filter((a) => m.actions.includes(a) && p?.[a]).map((a) => COURT[a]);
            return (
              <div key={m.code} style={{ background: "#fff", borderRadius: 8, padding: "6px 8px", marginLeft: m.parent ? 12 : 0, fontSize: 11.5 }}>
                <strong>{m.emoji} {m.libelle}</strong>
                <span style={{ display: "block", color: MUTED, fontSize: 10.5 }}>
                  {acts.join(" · ") || "Accès"}{m.perimetre && p ? ` — ${V3_PERIMETRES.find((x) => x.value === p.perimetre)?.label}` : ""}
                </span>
              </div>
            );
          }) : <p style={{ fontSize: 12, color: MUTED, textAlign: "center", marginTop: 60 }}>Aucune rubrique : l'utilisateur voit seulement un message d'accueil.</p>}
        </div>
        <div style={{ display: "flex", borderTop: `1px solid ${LINE}`, background: "#fff", minHeight: 46 }}>
          {nav.slice(0, 7).map((i) => (
            <span key={i.href} style={{ flex: 1, minWidth: 0, textAlign: "center", fontSize: 9, padding: "6px 1px", color: MUTED }}>
              <span style={{ display: "block", fontSize: 15 }}>{i.emoji}</span>
              <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nav.length > 5 ? i.court ?? i.label : i.label}</span>
            </span>
          ))}
        </div>
      </div>
      <p style={{ margin: 0, fontSize: 11.5, color: MUTED, textAlign: "center" }}>Menu et rubriques tels que l'utilisateur les verra. Les rubriques non autorisées n'apparaissent nulle part.</p>
    </div>
  );
}

/* ------------------------------ Vue principale ------------------------------ */
export function PermissionsView({ load }: { load: V3PermAdminLoad }) {
  const [onglet, setOnglet] = useState<"comptes" | "profils" | "journal">("comptes");
  const [q, setQ] = useState("");
  const [filtreProfil, setFiltreProfil] = useState("");
  const [compteId, setCompteId] = useState<string | null>(null);
  const [profilEdit, setProfilEdit] = useState<V3ProfilAdmin | "new" | null>(null);
  const [creer, setCreer] = useState(false);

  const profils = useMemo(() => new Map(load.profils.map((p) => [p.id, p])), [load.profils]);
  if (!load.ready) return <div style={card}><p className="v3-h1">Utilisateurs et permissions</p><p style={{ fontSize: 14 }}>Chargement impossible : {load.error}</p></div>;

  const list = load.comptes.filter((c) =>
    (!q || `${c.nom ?? ""} ${c.email} ${c.fonction ?? ""}`.toLowerCase().includes(q.toLowerCase())) &&
    (!filtreProfil || (filtreProfil === "inactif" ? !c.actif : c.profilId === filtreProfil))
  );
  const compte = compteId ? load.comptes.find((c) => c.id === compteId) ?? null : null;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12, minWidth: 0 }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Utilisateurs et permissions</p>
          <p style={{ margin: 0, fontSize: 12, color: MUTED }}>{load.comptes.filter((c) => c.actif).length} comptes actifs · {load.profils.length} profils</p>
        </div>
        {onglet === "profils"
          ? <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={() => setProfilEdit("new")}>+ Profil</button>
          : <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={() => setCreer(true)}>+ Compte</button>}
      </header>

      <div style={{ display: "flex", gap: 4, borderBottom: `1px solid ${LINE}`, overflowX: "auto" }}>
        {([["comptes", "Comptes"], ["profils", "Profils"], ["journal", "Historique"]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setOnglet(k)}
            style={{ border: 0, background: "none", padding: "6px 10px", fontSize: 13.5, fontWeight: onglet === k ? 800 : 600, color: onglet === k ? VERT : MUTED, borderBottom: `2px solid ${onglet === k ? VERT : "transparent"}`, flex: "0 0 auto" }}>{l}</button>
        ))}
      </div>

      {onglet === "comptes" ? (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 42%)", gap: 6 }}>
            <input className="v3-input" style={{ minWidth: 0 }} placeholder="Nom, email, fonction…" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="v3-input" style={{ width: "100%", minWidth: 0 }} value={filtreProfil} onChange={(e) => setFiltreProfil(e.target.value)}>
              <option value="">Tous les profils</option>
              {load.profils.map((p) => <option key={p.id} value={p.id}>{p.libelle}</option>)}
              <option value="inactif">Désactivés</option>
            </select>
          </div>
          <section style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8 }}>
            {list.map((c) => {
              const p = c.profilId ? profils.get(c.profilId) : null;
              return (
                <div key={c.id} style={{ ...card, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8, opacity: c.actif ? 1 : 0.6 }}>
                  <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <Avatar c={c} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: 0, fontWeight: 800, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.nom ?? c.email}</p>
                      <p style={{ margin: 0, fontSize: 11.5, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{[c.fonction, c.email].filter(Boolean).join(" · ")}</p>
                    </div>
                    <span style={{ fontSize: 11, fontWeight: 800, color: c.actif ? VERT : ROUGE, whiteSpace: "nowrap" }}>● {c.actif ? "Actif" : "Désactivé"}</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11.5, color: MUTED }}>
                    <span style={{ background: "#e7f3ec", color: VERT, borderRadius: 6, padding: "1px 7px", fontWeight: 800 }}>
                      {c.proprietaire ? "Administrateur principal" : p?.libelle ?? "Sans profil"}{c.personnalise && !c.proprietaire ? " · personnalisé" : ""}
                    </span>
                    <span>{c.proprietaire ? "Toutes les" : nbRubriques(c.perms)} rubriques</span>
                    <span suppressHydrationWarning>· connecté {fmt(c.derniereConnexion)}</span>
                    {c.notif20h ? <span title="Reçoit le programme à 20h">· 🔔{c.telephonesPush ? ` 📲${c.telephonesPush}` : ""}</span> : null}
                  </div>
                  {c.proprietaire ? (
                    <p style={{ margin: 0, fontSize: 11.5, color: MUTED }}>Compte protégé : accès complet et gestion des droits, non modifiable.</p>
                  ) : (
                    <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" style={{ justifySelf: "start" }} onClick={() => setCompteId(c.id)}>Gérer les permissions</button>
                  )}
                </div>
              );
            })}
            {!list.length ? <p style={{ fontSize: 13, color: MUTED }}>Aucun compte.</p> : null}
          </section>
        </>
      ) : onglet === "profils" ? (
        <section style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8 }}>
          {load.profils.map((p) => (
            <button key={p.id} type="button" onClick={() => setProfilEdit(p)} style={{ ...card, textAlign: "left", display: "grid", gap: 4 }}>
              <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <strong style={{ fontSize: 14 }}>{p.libelle}</strong>
                <span style={{ fontSize: 11.5, color: MUTED }}>{p.nbComptes} compte{p.nbComptes > 1 ? "s" : ""}</span>
              </span>
              <span style={{ fontSize: 12, color: MUTED }}>{p.description}</span>
              <span style={{ fontSize: 11.5, color: VERT, fontWeight: 700 }}>
                {V3_MODULES.filter((m) => !m.parent && p.perms[m.code]?.acces).map((m) => `${m.emoji} ${m.libelle}`).join("  ") || "Aucune rubrique"}
              </span>
            </button>
          ))}
        </section>
      ) : (
        <section style={{ ...card, padding: "2px 12px" }}>
          {load.journal.map((l) => (
            <div key={l.id} style={{ padding: "9px 0", borderBottom: `1px solid ${LINE}`, fontSize: 12.5 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <strong>{l.action}{l.cible ? ` — ${l.cible}` : ""}</strong>
                <span style={{ color: MUTED, whiteSpace: "nowrap" }}>{fmt(l.at)}</span>
              </div>
              <div style={{ color: MUTED, fontSize: 11.5 }}>par {l.par ?? "—"}</div>
              {l.detail && Object.keys(l.detail).length ? (
                <div style={{ color: "#374151", fontSize: 11.5, marginTop: 2 }}>
                  {Object.entries(l.detail).slice(0, 8).map(([k, v]) => <div key={k}>{k} : {typeof v === "object" ? JSON.stringify(v) : String(v)}</div>)}
                </div>
              ) : null}
            </div>
          ))}
          {!load.journal.length ? <p style={{ fontSize: 13, color: MUTED }}>Aucune modification enregistrée.</p> : null}
        </section>
      )}

      {creer ? <FormCompte load={load} onClose={() => setCreer(false)} /> : null}
      {compte ? <GestionCompte c={compte} load={load} onClose={() => setCompteId(null)} /> : null}
      {profilEdit ? <FormProfil p={profilEdit === "new" ? null : profilEdit} onClose={() => setProfilEdit(null)} /> : null}
    </div>
  );
}

/* --------------------------- Gestion d'un compte --------------------------- */
function GestionCompte({ c, load, onClose }: { c: V3CompteAdmin; load: V3PermAdminLoad; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [vue, setVue] = useState<"droits" | "fiche" | "compte" | "apercu">("droits");
  const [perms, setPerms] = useState<V3PermMap>(c.perms);
  const [profilChoisi, setProfilChoisi] = useState(c.profilId ?? "");
  const [copieDe, setCopieDe] = useState("");
  const [res, setRes] = useState<V3PermResult | null>(null);
  const modifie = JSON.stringify(perms) !== JSON.stringify(c.perms);
  const profil = load.profils.find((p) => p.id === c.profilId);
  const run = (fn: () => Promise<V3PermResult>, apres?: () => void) =>
    start(async () => {
      const r = await fn();
      setRes(r);
      if (r.ok) { apres?.(); router.refresh(); }
    });

  const toutes = () => {
    const n: V3PermMap = {};
    for (const m of V3_MODULES) n[m.code] = { ...V3_PERM_TOTALE };
    setPerms(n);
  };

  return (
    <Feuille titre={c.nom ?? c.email} sous={`${profil?.libelle ?? "Sans profil"}${c.personnalise ? " · personnalisé" : ""} · ${c.email}`} onClose={onClose}
      pied={vue === "droits" ? (
        <div style={{ display: "grid", gap: 6 }}>
          <Message r={res} />
          <button type="button" className="v3-btn v3-btn-primary" disabled={pending || !modifie} onClick={() => run(() => enregistrerPermissionsAction(c.id, perms))}>
            {pending ? "Enregistrement…" : modifie ? "Enregistrer les permissions" : "Aucune modification"}
          </button>
        </div>
      ) : res ? <Message r={res} /> : null}>
      <div style={{ display: "flex", gap: 4, overflowX: "auto", position: "sticky", top: 0, background: "#fff", zIndex: 2, paddingBottom: 4 }}>
        {([["droits", "Permissions"], ["fiche", "Fiche et périmètre"], ["compte", "Compte"], ["apercu", "Aperçu"]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => { setVue(k); setRes(null); }}
            style={{ border: `1px solid ${vue === k ? VERT : LINE}`, background: vue === k ? VERT : "#fff", color: vue === k ? "#fff" : "#1f2937", borderRadius: 99, padding: "5px 11px", fontSize: 12.5, fontWeight: 700, flex: "0 0 auto" }}>{l}</button>
        ))}
      </div>

      {vue === "droits" ? (
        <>
          <section style={{ ...card, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8, background: "#f8faf9" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 6 }}>
              <select className="v3-input" value={profilChoisi} onChange={(e) => setProfilChoisi(e.target.value)}>
                <option value="">Choisir un profil…</option>
                {load.profils.map((p) => <option key={p.id} value={p.id}>{p.libelle}</option>)}
              </select>
              <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" disabled={!profilChoisi || pending}
                onClick={() => run(() => appliquerProfilAction(c.id, profilChoisi), () => setPerms(load.profils.find((p) => p.id === profilChoisi)?.perms ?? {}))}>Appliquer</button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 6 }}>
              <select className="v3-input" value={copieDe} onChange={(e) => setCopieDe(e.target.value)}>
                <option value="">Copier les droits d'un autre compte…</option>
                {load.comptes.filter((x) => x.id !== c.id && !x.proprietaire).map((x) => <option key={x.id} value={x.id}>{x.nom ?? x.email}</option>)}
              </select>
              <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" disabled={!copieDe}
                onClick={() => setPerms({ ...(load.comptes.find((x) => x.id === copieDe)?.perms ?? {}) })}>Copier</button>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={toutes}>Tout activer</button>
              <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setPerms({})}>Tout désactiver</button>
              <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" disabled={!profil} onClick={() => profil && setPerms({ ...profil.perms })}>Réinitialiser au profil</button>
              {modifie ? <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setPerms(c.perms)}>Annuler</button> : null}
            </div>
            <p style={{ margin: 0, fontSize: 11.5, color: MUTED }}>« Appliquer » enregistre tout de suite le profil. Les autres boutons préparent les droits : confirmez avec « Enregistrer ».</p>
          </section>
          <Matrice perms={perms} onChange={setPerms} disabled={pending} />
        </>
      ) : vue === "fiche" ? (
        <FicheCompte c={c} load={load} pending={pending} run={run} />
      ) : vue === "compte" ? (
        <CompteParametres c={c} pending={pending} run={run} />
      ) : (
        <Apercu perms={perms} nom={c.nom ?? c.email} />
      )}
    </Feuille>
  );
}

function FicheCompte({ c, load, pending, run }: { c: V3CompteAdmin; load: V3PermAdminLoad; pending: boolean; run: (fn: () => Promise<V3PermResult>) => void }) {
  const [prenom, setPrenom] = useState((c.nom ?? "").split(" ")[0] ?? "");
  const [nom, setNom] = useState((c.nom ?? "").split(" ").slice(1).join(" "));
  const [fonction, setFonction] = useState(c.fonction ?? "");
  const [cats, setCats] = useState<string[]>(c.categories);
  const [joueurs, setJoueurs] = useState<string[]>(c.joueurs);
  const [qj, setQj] = useState("");
  const perimetres = new Set(Object.values(c.perms).map((p) => p.perimetre));
  const proposes = load.joueurs.filter((j) => !joueurs.includes(j.id) && qj.length >= 2 && j.nom.toLowerCase().includes(qj.toLowerCase())).slice(0, 8);
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <section style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8 }}>
        <p style={titre}>Identité</p>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
          <input className="v3-input" value={prenom} onChange={(e) => setPrenom(e.target.value)} placeholder="Prénom" />
          <input className="v3-input" value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Nom" />
        </div>
        <input className="v3-input" value={fonction} onChange={(e) => setFonction(e.target.value)} placeholder="Fonction (ex. Coach U14, Kiné, Comptable)" />
      </section>
      <section style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8 }}>
        <p style={titre}>Catégories attribuées</p>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {load.categories.map((k) => {
            const on = cats.includes(k);
            return <button key={k} type="button" onClick={() => setCats(on ? cats.filter((x) => x !== k) : [...cats, k])}
              style={{ border: `1px solid ${on ? VERT : LINE}`, background: on ? VERT : "#fff", color: on ? "#fff" : "#1f2937", borderRadius: 99, padding: "4px 11px", fontSize: 12.5, fontWeight: 700 }}>{k}</button>;
          })}
        </div>
        {!perimetres.has("categorie") ? <p style={{ margin: 0, fontSize: 11.5, color: MUTED }}>Utilisé pour les rubriques réglées sur « Catégories attribuées ».</p> : null}
      </section>
      <section style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8 }}>
        <p style={titre}>Joueurs attribués ({joueurs.length})</p>
        <input className="v3-input" value={qj} onChange={(e) => setQj(e.target.value)} placeholder="Ajouter un joueur…" />
        {proposes.map((j) => (
          <button key={j.id} type="button" className="v3-btn v3-btn-ghost v3-btn-compact" style={{ justifyContent: "flex-start" }} onClick={() => { setJoueurs([...joueurs, j.id]); setQj(""); }}>
            + {j.nom} <span style={{ color: MUTED }}>{j.categorie ?? ""}</span>
          </button>
        ))}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {joueurs.map((id) => {
            const j = load.joueurs.find((x) => x.id === id);
            return <span key={id} style={{ background: "#f3f4f6", borderRadius: 99, padding: "3px 4px 3px 10px", fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 4 }}>
              {j?.nom ?? "Joueur"}<button type="button" aria-label="Retirer" onClick={() => setJoueurs(joueurs.filter((x) => x !== id))} style={{ border: 0, background: "none", color: MUTED, fontSize: 14 }}>×</button>
            </span>;
          })}
        </div>
        {!perimetres.has("attribues") ? <p style={{ margin: 0, fontSize: 11.5, color: MUTED }}>Utilisé pour les rubriques réglées sur « Joueurs attribués ».</p> : null}
      </section>
      {perimetres.has("perso") ? (
        <p style={{ margin: 0, fontSize: 12, color: c.joueurLie ? VERT : "#b45309", background: c.joueurLie ? "#eef7f1" : "#fff7ed", borderRadius: 8, padding: "6px 10px" }}>
          {c.joueurLie ? `Données personnelles reliées à la fiche joueur : ${c.joueurLie}.` : "Aucune fiche joueur avec cet email : les rubriques « Ses données » resteront vides tant que l'email de la fiche joueur ne correspond pas."}
        </p>
      ) : null}
      <button type="button" className="v3-btn v3-btn-primary" disabled={pending} onClick={() => run(() => infosCompteAction(c.id, { prenom, nom, fonction, categories: cats, joueurs }))}>Enregistrer la fiche</button>
    </div>
  );
}

function CompteParametres({ c, pending, run }: { c: V3CompteAdmin; pending: boolean; run: (fn: () => Promise<V3PermResult>) => void }) {
  const [mdp, setMdp] = useState("");
  const [confirme, setConfirme] = useState(false);
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <Ligne label="Programme de demain à 20h" sub={c.telephonesPush ? `${c.telephonesPush} téléphone(s) abonné(s)` : "Aucun téléphone abonné : la personne doit toucher 📲 dans l'app"}>
        <Switch on={c.notif20h} disabled={pending} onChange={(v) => run(() => notifAction(c.id, v))} />
      </Ligne>
      <section style={{ display: "grid", gap: 6 }}>
        <p style={titre}>Nouveau mot de passe</p>
        <div style={{ display: "flex", gap: 6 }}>
          <input className="v3-input" style={{ flex: 1, minWidth: 0, fontFamily: "ui-monospace, monospace" }} autoComplete="new-password" value={mdp} onChange={(e) => setMdp(e.target.value)} placeholder="8 caractères minimum" />
          <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setMdp(genererMotDePasse())}>Générer</button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 6 }}>
          <button type="button" className="v3-btn v3-btn-ghost" disabled={pending || mdp.length < 8} onClick={() => run(() => motDePasseAction(c.id, mdp))}>Enregistrer le mot de passe</button>
          {mdp.length >= 8 ? <a className="v3-btn v3-btn-ghost" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Votre mot de passe CNE Planning (${c.email}) : ${mdp}\nhttps://centre-national-frmt.vercel.app`)}`}>WhatsApp</a> : null}
        </div>
      </section>
      <section style={{ display: "grid", gap: 6 }}>
        <p style={titre}>Statut du compte</p>
        {c.actif ? (
          confirme ? (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <button type="button" className="v3-btn v3-btn-ghost" onClick={() => setConfirme(false)}>Annuler</button>
              <button type="button" className="v3-btn" style={{ background: ROUGE, color: "#fff" }} disabled={pending} onClick={() => run(() => actifAction(c.id, false))}>Confirmer</button>
            </div>
          ) : <button type="button" className="v3-btn v3-btn-ghost" style={{ color: ROUGE }} onClick={() => setConfirme(true)}>Désactiver le compte</button>
        ) : <button type="button" className="v3-btn v3-btn-primary" disabled={pending} onClick={() => run(() => actifAction(c.id, true))}>Réactiver le compte</button>}
        <p style={{ margin: 0, fontSize: 11.5, color: MUTED }}>Créé {fmt(c.creeLe)} · dernière connexion {fmt(c.derniereConnexion)}. Un compte désactivé ne peut plus se connecter ; ses données sont conservées.</p>
      </section>
    </div>
  );
}

/* ------------------------------ Création de compte ------------------------------ */
/** Nom d'utilisateur automatique « prenom.nom@joueur.frmt.ma » (aucune boîte mail requise), unique parmi les comptes et fiches. */
function identifiantJoueur(prenom: string, nom: string, load: V3PermAdminLoad): string {
  const slug = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "");
  const base = [slug(prenom), slug(nom)].filter(Boolean).join(".") || "joueur";
  const pris = new Set([...load.comptes.map((c) => c.email.toLowerCase()), ...load.joueurs.map((j) => (j.email ?? "").toLowerCase())]);
  let n = 1;
  let id = `${base}@joueur.frmt.ma`;
  while (pris.has(id)) id = `${base}${++n}@joueur.frmt.ma`;
  return id;
}

function FormCompte({ load, onClose }: { load: V3PermAdminLoad; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const defaut = load.profils.find((p) => p.code === "direction")?.id ?? load.profils[0]?.id ?? "";
  const [f, setF] = useState({ prenom: "", nom: "", email: "", fonction: "", motDePasse: genererMotDePasse(), profilId: defaut, notif20h: false, joueurId: "" });
  const [res, setRes] = useState<V3PermResult | null>(null);
  const [fait, setFait] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const profil = load.profils.find((p) => p.id === f.profilId);
  const estJoueur = profil?.roleBase === "joueur";
  const [rechJ, setRechJ] = useState("");
  const fichesJ = load.joueurs.filter((j) => !rechJ || j.nom.toLowerCase().includes(rechJ.toLowerCase())).slice(0, 60);
  const texte = `Bonjour ${f.prenom},\nVotre accès CNE Planning est prêt :\nhttps://centre-national-frmt.vercel.app\n${estJoueur ? "Nom d'utilisateur" : "Identifiant"} : ${f.email.trim().toLowerCase()}\nMot de passe : ${f.motDePasse}\nPensez à activer les notifications 📲 depuis l'application.${estJoueur ? "\nVous pouvez changer votre mot de passe dans l'onglet Profil." : ""}`;
  return (
    <Feuille titre="Nouveau compte" onClose={onClose} pied={fait ? (
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
        <button type="button" className="v3-btn v3-btn-ghost" onClick={() => void navigator.clipboard?.writeText(texte)}>Copier</button>
        <a className="v3-btn v3-btn-primary" style={{ background: "#25D366", borderColor: "#25D366", textAlign: "center" }} target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(texte)}`}>WhatsApp</a>
        <button type="button" className="v3-btn v3-btn-ghost" onClick={onClose}>Terminer</button>
      </div>
    ) : (
      <div style={{ display: "grid", gap: 6 }}>
        <Message r={res} />
        <button type="button" className="v3-btn v3-btn-primary" disabled={pending || !f.email || f.motDePasse.length < 8 || !f.profilId || (estJoueur && !f.joueurId)}
          onClick={() => start(async () => { const r = await creerCompteAction({ ...f, joueurId: estJoueur ? f.joueurId : null }); setRes(r); if (r.ok) { setFait(true); router.refresh(); } })}>
          {pending ? "Création…" : "Créer le compte"}
        </button>
      </div>
    )}>
      {fait ? (
        <>
          <Message r={res} />
          <section style={{ ...card, background: "#f8faf9" }}>
            <p style={titre}>Message à transmettre</p>
            <pre style={{ margin: 0, whiteSpace: "pre-wrap", fontSize: 13, fontFamily: "inherit" }}>{texte}</pre>
          </section>
        </>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            <input className="v3-input" placeholder="Prénom" value={f.prenom} onChange={(e) => set("prenom", e.target.value)} />
            <input className="v3-input" placeholder="Nom" value={f.nom} onChange={(e) => set("nom", e.target.value)} />
          </div>
          <input className="v3-input" type="email" inputMode="email" autoCapitalize="none" placeholder={estJoueur ? "Nom d'utilisateur (généré)" : "Email (identifiant)"} value={f.email} onChange={(e) => set("email", e.target.value)} />
          <input className="v3-input" placeholder="Fonction (ex. Kiné, Coach U12)" value={f.fonction} onChange={(e) => set("fonction", e.target.value)} />
          <div style={{ display: "flex", gap: 6 }}>
            <input className="v3-input" style={{ flex: 1, minWidth: 0, fontFamily: "ui-monospace, monospace" }} autoComplete="new-password" value={f.motDePasse} onChange={(e) => set("motDePasse", e.target.value)} />
            <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => set("motDePasse", genererMotDePasse())}>Générer</button>
          </div>
          <section style={{ display: "grid", gap: 6 }}>
            <p style={titre}>Profil</p>
            {load.profils.map((p) => (
              <button key={p.id} type="button" onClick={() => set("profilId", p.id)}
                style={{ textAlign: "left", border: `1.5px solid ${f.profilId === p.id ? VERT : LINE}`, background: f.profilId === p.id ? "#f1f8f4" : "#fff", borderRadius: 10, padding: "8px 10px" }}>
                <span style={{ display: "block", fontWeight: 800, fontSize: 13.5 }}>{f.profilId === p.id ? "● " : "○ "}{p.libelle}</span>
                <span style={{ display: "block", fontSize: 11.5, color: MUTED }}>{p.description}</span>
              </button>
            ))}
            {estJoueur ? (
              <div style={{ display: "grid", gap: 6, border: `1.5px solid ${VERT}`, borderRadius: 10, padding: 10, background: "#f1f8f4" }}>
                <p style={titre}>Fiche du joueur (obligatoire)</p>
                <input className="v3-input" placeholder="Rechercher un joueur…" value={rechJ} onChange={(e) => setRechJ(e.target.value)} />
                <select className="v3-input" size={5} value={f.joueurId} onChange={(e) => {
                  const j = load.joueurs.find((x) => x.id === e.target.value);
                  setF((x) => ({ ...x, joueurId: e.target.value, prenom: j?.prenom ?? x.prenom, nom: j?.nomFamille ?? x.nom, email: j ? (j.email ?? identifiantJoueur(j.prenom, j.nomFamille, load)) : x.email }));
                }}>
                  {fichesJ.map((j) => <option key={j.id} value={j.id}>{j.nom}{j.categorie ? ` · ${j.categorie}` : ""}{j.email ? " · ✉️" : ""}</option>)}
                </select>
                <p style={{ margin: 0, fontSize: 11.5, color: MUTED }}>Le compte est relié à cette fiche par l'e-mail, et l'espace joueur (accueil, programme, demandes, hébergement, profil) est activé automatiquement.</p>
              </div>
            ) : null}
            {profil ? <p style={{ margin: 0, fontSize: 11.5, color: MUTED }}>Les droits pourront être ajustés ensuite avec « Gérer les permissions ».</p> : null}
          </section>
          <Ligne label="Programme de demain à 20h" sub="Notification sur son téléphone, une fois 📲 activé">
            <Switch on={f.notif20h} onChange={(v) => set("notif20h", v)} />
          </Ligne>
        </>
      )}
    </Feuille>
  );
}

/* ------------------------------ Profils ------------------------------ */
function FormProfil({ p, onClose }: { p: V3ProfilAdmin | null; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [libelle, setLibelle] = useState(p?.libelle ?? "");
  const [description, setDescription] = useState(p?.description ?? "");
  const [roleBase, setRoleBase] = useState<V3RoleBase>(p?.roleBase ?? "consultation");
  const [perms, setPerms] = useState<V3PermMap>(p?.perms ?? {});
  const [propager, setPropager] = useState(true);
  const [res, setRes] = useState<V3PermResult | null>(null);
  const [apercu, setApercu] = useState(false);
  return (
    <Feuille titre={p ? `Profil ${p.libelle}` : "Nouveau profil"} sous={p ? `${p.nbComptes} compte(s)${p.systeme ? " · prédéfini" : ""}` : undefined} onClose={onClose}
      pied={(
        <div style={{ display: "grid", gap: 6 }}>
          <Message r={res} />
          {p && p.nbComptes ? (
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }}>
              <input type="checkbox" checked={propager} onChange={(e) => setPropager(e.target.checked)} />
              Mettre à jour les comptes qui utilisent ce profil (sauf comptes personnalisés)
            </label>
          ) : null}
          <div style={{ display: "grid", gridTemplateColumns: p && !p.systeme ? "auto 1fr" : "1fr", gap: 6 }}>
            {p && !p.systeme ? (
              <button type="button" className="v3-btn v3-btn-ghost" style={{ color: ROUGE }} disabled={pending}
                onClick={() => { if (window.confirm(`Supprimer le profil « ${p.libelle} » ?`)) start(async () => { const r = await supprimerProfilAction(p.id); setRes(r); if (r.ok) { router.refresh(); onClose(); } }); }}>Supprimer</button>
            ) : null}
            <button type="button" className="v3-btn v3-btn-primary" disabled={pending || !libelle.trim()}
              onClick={() => start(async () => { const r = await enregistrerProfilAction({ id: p?.id ?? null, libelle, description, roleBase, perms, propager }); setRes(r); if (r.ok) { router.refresh(); if (!p) onClose(); } })}>
              {pending ? "Enregistrement…" : "Enregistrer le profil"}
            </button>
          </div>
        </div>
      )}>
      <input className="v3-input" placeholder="Nom du profil (ex. Médecin, Comptable, Partenaire)" value={libelle} onChange={(e) => setLibelle(e.target.value)} />
      <input className="v3-input" placeholder="Description courte" value={description} onChange={(e) => setDescription(e.target.value)} />
      <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 600 }}>
        Type de compte
        <select className="v3-input" value={roleBase} onChange={(e) => setRoleBase(e.target.value as V3RoleBase)}>
          {V3_ROLE_BASE.map((r) => <option key={r.value} value={r.value}>{r.label} — {r.detail}</option>)}
        </select>
      </label>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => { const n: V3PermMap = {}; for (const m of V3_MODULES) n[m.code] = { ...V3_PERM_TOTALE }; setPerms(n); }}>Tout activer</button>
        <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setPerms({})}>Tout désactiver</button>
        <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setApercu((v) => !v)}>{apercu ? "Masquer l'aperçu" : "Aperçu"}</button>
      </div>
      {apercu ? <Apercu perms={perms} nom={libelle || "Nouveau profil"} /> : null}
      <Matrice perms={perms} onChange={setPerms} disabled={pending} />
    </Feuille>
  );
}
