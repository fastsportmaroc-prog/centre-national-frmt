"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  changerActifAction,
  changerMotDePasseAction,
  changerNomAction,
  changerNotifAction,
  changerRoleAction,
  creerCompteAction,
} from "@/v3/lib/comptes-actions";
import {
  V3_COMPTE_ROLES,
  V3_COMPTE_ROLE_LABEL,
  V3_MATRICE,
  type V3Compte,
  type V3CompteResult,
  type V3CompteRole,
  type V3ComptesLoad,
} from "@/v3/lib/comptes-types";

const VERT = "#006233";
const MUTED = "#6b7280";
const LINE = "#e7ebe9";
const card: React.CSSProperties = { background: "#fff", border: `1px solid ${LINE}`, borderRadius: 12, padding: 12 };
const titre: React.CSSProperties = { margin: "0 0 8px", fontSize: 12, fontWeight: 800, letterSpacing: ".04em", textTransform: "uppercase", color: MUTED };
const ROLE_COULEUR: Record<V3CompteRole, [string, string]> = {
  admin: ["#e7f3ec", VERT],
  coach: ["#e8effd", "#1d4ed8"],
  consultation: ["#fdf3e3", "#b45309"],
  joueur: ["#f3f4f6", "#374151"],
};

function genererMotDePasse(): string {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const buf = new Uint32Array(10);
  crypto.getRandomValues(buf);
  return `Cne-${[...buf].map((n) => a[n % a.length]).join("")}`;
}

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Casablanca" }) : "jamais";

function Badge({ role }: { role: V3CompteRole }) {
  const [bg, fg] = ROLE_COULEUR[role];
  return <span style={{ background: bg, color: fg, borderRadius: 6, padding: "1px 7px", fontSize: 11, fontWeight: 800 }}>{V3_COMPTE_ROLE_LABEL[role]}</span>;
}

function Champ({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 600, color: "#374151" }}>
      {label}
      {children}
    </label>
  );
}

function MotDePasse({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [voir, setVoir] = useState(true);
  return (
    <div style={{ display: "flex", gap: 6 }}>
      <input className="v3-input" style={{ flex: 1, minWidth: 0, fontFamily: "ui-monospace, monospace" }} type={voir ? "text" : "password"} autoComplete="new-password" value={value} onChange={(e) => onChange(e.target.value)} placeholder="8 caractères minimum" />
      <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => onChange(genererMotDePasse())}>Générer</button>
      <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setVoir((v) => !v)}>{voir ? "Masquer" : "Voir"}</button>
    </div>
  );
}

function Feuille({ titre: t, onClose, children }: { titre: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="v3-panel-backdrop" onClick={onClose}>
      <div className="v3-sheet" style={{ display: "grid", gap: 12, maxHeight: "90vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <p className="v3-h1" style={{ margin: 0, fontSize: 18, overflow: "hidden", textOverflow: "ellipsis" }}>{t}</p>
          <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={onClose}>Fermer</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Message({ r }: { r: V3CompteResult | null }) {
  if (!r) return null;
  return (
    <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: r.ok ? VERT : "#C1272D", background: r.ok ? "#eef7f1" : "#fdeeee", borderRadius: 8, padding: "6px 10px" }}>
      {r.ok ? r.message ?? "Enregistré." : r.error}
    </p>
  );
}

function SelectRole({ value, onChange, disabled }: { value: V3CompteRole; onChange: (r: V3CompteRole) => void; disabled?: boolean }) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      {V3_COMPTE_ROLES.map((r) => (
        <button key={r.value} type="button" disabled={disabled} onClick={() => onChange(r.value)}
          style={{ textAlign: "left", border: `1.5px solid ${value === r.value ? VERT : LINE}`, background: value === r.value ? "#f1f8f4" : "#fff", borderRadius: 10, padding: "8px 10px", cursor: disabled ? "default" : "pointer", opacity: disabled && value !== r.value ? 0.5 : 1 }}>
          <span style={{ display: "block", fontWeight: 800, fontSize: 13.5 }}>{value === r.value ? "● " : "○ "}{r.label}</span>
          <span style={{ display: "block", fontSize: 11.5, color: MUTED }}>{r.detail}</span>
        </button>
      ))}
    </div>
  );
}

function Interrupteur({ on, onChange, label, sub, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; sub?: string; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={() => onChange(!on)}
      style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, width: "100%", border: `1px solid ${LINE}`, borderRadius: 10, padding: "8px 10px", background: "#fff", textAlign: "left" }}>
      <span>
        <span style={{ display: "block", fontWeight: 700, fontSize: 13.5 }}>{label}</span>
        {sub ? <span style={{ display: "block", fontSize: 11.5, color: MUTED }}>{sub}</span> : null}
      </span>
      <span style={{ width: 40, height: 22, borderRadius: 99, background: on ? VERT : "#d1d5db", position: "relative", flex: "0 0 auto" }}>
        <span style={{ position: "absolute", top: 3, left: on ? 21 : 3, width: 16, height: 16, borderRadius: 99, background: "#fff", transition: "left .15s" }} />
      </span>
    </button>
  );
}

export function ParametresView({ load }: { load: V3ComptesLoad }) {
  const [onglet, setOnglet] = useState<"comptes" | "droits">("comptes");
  const [q, setQ] = useState("");
  const [filtre, setFiltre] = useState<"" | V3CompteRole | "inactif">("");
  const [creer, setCreer] = useState(false);
  const [fiche, setFiche] = useState<V3Compte | null>(null);

  if (!load.ready) {
    return <div style={card}><p className="v3-h1">Paramètres</p><p style={{ fontSize: 14 }}>Chargement impossible : {load.error}</p></div>;
  }
  const list = load.comptes.filter((c) =>
    (!q || `${c.email} ${c.nom ?? ""}`.toLowerCase().includes(q.toLowerCase())) &&
    (!filtre || (filtre === "inactif" ? !c.actif : c.actif && c.role === filtre))
  );
  const compte = (r: V3CompteRole) => load.comptes.filter((c) => c.actif && c.role === r).length;
  const ficheActuelle = fiche ? load.comptes.find((c) => c.id === fiche.id) ?? fiche : null;

  return (
    <div style={{ display: "grid", gap: 12, minWidth: 0 }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div>
          <p style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>⚙️ Paramètres</p>
          <p style={{ margin: 0, fontSize: 12, color: MUTED }}>Comptes et autorisations · visible uniquement par vous</p>
        </div>
        <button type="button" className="v3-btn v3-btn-primary v3-btn-compact" onClick={() => setCreer(true)}>+ Compte</button>
      </header>

      <div style={{ display: "flex", gap: 4, borderBottom: `1px solid ${LINE}` }}>
        {([["comptes", `Comptes (${load.comptes.length})`], ["droits", "Autorisations par rôle"]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setOnglet(k)}
            style={{ border: 0, background: "none", padding: "6px 10px", fontSize: 13.5, fontWeight: onglet === k ? 800 : 600, color: onglet === k ? VERT : MUTED, borderBottom: `2px solid ${onglet === k ? VERT : "transparent"}` }}>{l}</button>
        ))}
      </div>

      {onglet === "comptes" ? (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
            {(["admin", "coach", "consultation", "joueur"] as V3CompteRole[]).map((r) => (
              <button key={r} type="button" onClick={() => setFiltre(filtre === r ? "" : r)}
                style={{ ...card, padding: "8px 6px", textAlign: "center", borderColor: filtre === r ? VERT : LINE }}>
                <span style={{ display: "block", fontSize: 18, fontWeight: 800 }}>{compte(r)}</span>
                <span style={{ fontSize: 11, color: MUTED }}>{V3_COMPTE_ROLE_LABEL[r]}</span>
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <input className="v3-input" style={{ flex: 1, minWidth: 0 }} placeholder="Rechercher un nom ou un email…" value={q} onChange={(e) => setQ(e.target.value)} />
            <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" style={{ borderColor: filtre === "inactif" ? VERT : undefined }} onClick={() => setFiltre(filtre === "inactif" ? "" : "inactif")}>Désactivés</button>
          </div>
          <section style={{ ...card, padding: "2px 10px" }}>
            {list.map((c) => (
              <button key={c.id} type="button" onClick={() => setFiche(c)}
                style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", border: 0, borderBottom: `1px solid ${LINE}`, background: "none", padding: "10px 2px", textAlign: "left", opacity: c.actif ? 1 : 0.55 }}>
                <span style={{ width: 34, height: 34, borderRadius: 99, background: ROLE_COULEUR[c.role][0], color: ROLE_COULEUR[c.role][1], display: "grid", placeItems: "center", fontWeight: 800, fontSize: 13, flex: "0 0 auto" }}>
                  {(c.nom ?? c.email).trim().charAt(0).toUpperCase()}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontWeight: 800, fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {c.nom ?? c.email}{c.estMoi ? <span style={{ color: MUTED, fontWeight: 500 }}> · vous</span> : null}
                  </span>
                  <span style={{ display: "block", fontSize: 11.5, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {c.email} · {c.actif ? `connecté ${fmt(c.derniereConnexion)}` : "désactivé"}
                  </span>
                </span>
                <span style={{ display: "grid", justifyItems: "end", gap: 3 }}>
                  <Badge role={c.role} />
                  <span style={{ fontSize: 11, color: MUTED }} title="Notification 20h · téléphones abonnés">
                    {c.notif20h ? "🔔" : "🔕"} {c.telephonesPush ? `📲${c.telephonesPush}` : ""}
                  </span>
                </span>
              </button>
            ))}
            {!list.length ? <p style={{ fontSize: 13, color: MUTED }}>Aucun compte.</p> : null}
          </section>
          <p style={{ margin: 0, fontSize: 11.5, color: MUTED }}>🔔 reçoit le programme de demain à 20h · 📲 nombre de téléphones où les notifications sont activées.</p>
        </>
      ) : (
        <section style={{ ...card, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 460 }}>
            <thead>
              <tr style={{ color: MUTED, textAlign: "left" }}>
                <th style={{ padding: "6px 4px" }}>Module</th>
                {(["admin", "coach", "consultation", "joueur"] as V3CompteRole[]).map((r) => <th key={r} style={{ padding: "6px 4px" }}><Badge role={r} /></th>)}
              </tr>
            </thead>
            <tbody>
              {V3_MATRICE.map((l) => (
                <tr key={l.module} style={{ borderTop: `1px solid ${LINE}` }}>
                  <td style={{ padding: "7px 4px", fontWeight: 700 }}>{l.module}</td>
                  {[l.admin, l.coach, l.consultation, l.joueur].map((v, i) => (
                    <td key={i} style={{ padding: "7px 4px", color: v === "—" ? "#c0c4c8" : v === "Modifier" ? VERT : "#111827", fontWeight: v === "Modifier" ? 700 : 500 }}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ margin: "8px 0 0", fontSize: 11.5, color: MUTED }}>
            Les droits suivent le rôle du compte. La page Paramètres et l'ancienne V2 restent réservées à votre compte.
          </p>
        </section>
      )}

      {creer ? <FormCreer onClose={() => setCreer(false)} /> : null}
      {ficheActuelle ? <FicheCompte c={ficheActuelle} onClose={() => setFiche(null)} /> : null}
    </div>
  );
}

function FormCreer({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [f, setF] = useState({ prenom: "", nom: "", email: "", motDePasse: genererMotDePasse(), role: "consultation" as V3CompteRole, notif20h: false });
  const [res, setRes] = useState<V3CompteResult | null>(null);
  const [cree, setCree] = useState<{ email: string; mdp: string } | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  function valider() {
    start(async () => {
      const r = await creerCompteAction(f);
      setRes(r);
      if (r.ok) {
        setCree({ email: f.email.trim().toLowerCase(), mdp: f.motDePasse });
        router.refresh();
      }
    });
  }
  const texte = cree ? `Bonjour ${f.prenom},\nVotre accès CNE Planning est prêt :\nhttps://centre-national-frmt.vercel.app\nIdentifiant : ${cree.email}\nMot de passe : ${cree.mdp}\nPensez à activer les notifications 📲 depuis l'application.` : "";

  return (
    <Feuille titre="Nouveau compte" onClose={onClose}>
      {cree ? (
        <>
          <Message r={res} />
          <section style={{ ...card, background: "#f8faf9" }}>
            <p style={titre}>Message à transmettre</p>
            <pre style={{ margin: 0, whiteSpace: "pre-wrap", fontSize: 13, fontFamily: "inherit" }}>{texte}</pre>
          </section>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <button type="button" className="v3-btn v3-btn-ghost" onClick={() => void navigator.clipboard?.writeText(texte)}>Copier</button>
            <a className="v3-btn v3-btn-primary" style={{ background: "#25D366", borderColor: "#25D366", textAlign: "center" }} href={`https://wa.me/?text=${encodeURIComponent(texte)}`} target="_blank" rel="noreferrer">WhatsApp</a>
          </div>
          <button type="button" className="v3-btn v3-btn-ghost" onClick={onClose}>Terminer</button>
        </>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <Champ label="Prénom"><input className="v3-input" value={f.prenom} onChange={(e) => set("prenom", e.target.value)} /></Champ>
            <Champ label="Nom"><input className="v3-input" value={f.nom} onChange={(e) => set("nom", e.target.value)} /></Champ>
          </div>
          <Champ label="Email (identifiant)"><input className="v3-input" type="email" inputMode="email" autoCapitalize="none" value={f.email} onChange={(e) => set("email", e.target.value)} placeholder="prenom.nom@frmt.ma" /></Champ>
          <Champ label="Mot de passe provisoire"><MotDePasse value={f.motDePasse} onChange={(v) => set("motDePasse", v)} /></Champ>
          <div><p style={titre}>Rôle</p><SelectRole value={f.role} onChange={(r) => set("role", r)} /></div>
          <Interrupteur on={f.notif20h} onChange={(v) => set("notif20h", v)} label="Programme de demain à 20h" sub="Notification sur son téléphone, une fois 📲 activé" />
          <Message r={res} />
          <button type="button" className="v3-btn v3-btn-primary" disabled={pending || !f.email || f.motDePasse.length < 8} onClick={valider}>
            {pending ? "Création…" : "Créer le compte"}
          </button>
        </>
      )}
    </Feuille>
  );
}

function FicheCompte({ c, onClose }: { c: V3Compte; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [res, setRes] = useState<V3CompteResult | null>(null);
  const [mdp, setMdp] = useState("");
  const [confirmeDesactiver, setConfirmeDesactiver] = useState(false);
  const [prenom, setPrenom] = useState((c.nom ?? "").split(" ")[0] ?? "");
  const [nom, setNom] = useState((c.nom ?? "").split(" ").slice(1).join(" "));
  const verrou = c.roleVerrouille || c.estMoi;

  const run = (fn: () => Promise<V3CompteResult>) =>
    start(async () => {
      const r = await fn();
      setRes(r);
      if (r.ok) router.refresh();
    });

  return (
    <Feuille titre={c.nom ?? c.email} onClose={onClose}>
      <p style={{ margin: 0, fontSize: 12.5, color: MUTED }}>
        {c.email} · créé {fmt(c.creeLe)} · dernière connexion {fmt(c.derniereConnexion)}
      </p>
      <Message r={res} />

      <section>
        <p style={titre}>Rôle et autorisations</p>
        {verrou ? <p style={{ margin: "0 0 6px", fontSize: 12, color: MUTED }}>{c.estMoi ? "Votre propre rôle n'est pas modifiable ici." : "Compte toujours administrateur."}</p> : null}
        <SelectRole value={c.role} disabled={verrou || pending} onChange={(r) => r !== c.role && run(() => changerRoleAction(c.id, r))} />
      </section>

      <section style={{ display: "grid", gap: 6 }}>
        <p style={titre}>Notifications</p>
        <Interrupteur on={c.notif20h} disabled={pending} onChange={(v) => run(() => changerNotifAction(c.email, v))}
          label="Programme de demain à 20h"
          sub={c.telephonesPush ? `${c.telephonesPush} téléphone(s) abonné(s)` : "Aucun téléphone abonné : la personne doit appuyer sur 📲 dans l'app"} />
      </section>

      <section style={{ display: "grid", gap: 6 }}>
        <p style={titre}>Nom affiché</p>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 6 }}>
          <input className="v3-input" value={prenom} onChange={(e) => setPrenom(e.target.value)} placeholder="Prénom" />
          <input className="v3-input" value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Nom" />
          <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" disabled={pending} onClick={() => run(() => changerNomAction(c.id, prenom, nom))}>OK</button>
        </div>
      </section>

      <section style={{ display: "grid", gap: 6 }}>
        <p style={titre}>Nouveau mot de passe</p>
        <MotDePasse value={mdp} onChange={setMdp} />
        <button type="button" className="v3-btn v3-btn-ghost" disabled={pending || mdp.length < 8} onClick={() => run(() => changerMotDePasseAction(c.id, mdp))}>Enregistrer le mot de passe</button>
        {mdp.length >= 8 && res?.ok && res.message === "Mot de passe modifié." ? (
          <a className="v3-btn v3-btn-ghost" style={{ textAlign: "center" }} target="_blank" rel="noreferrer"
            href={`https://wa.me/?text=${encodeURIComponent(`Votre nouveau mot de passe CNE Planning (${c.email}) : ${mdp}`)}`}>Envoyer par WhatsApp</a>
        ) : null}
      </section>

      {!c.estMoi && !c.roleVerrouille ? (
        <section style={{ display: "grid", gap: 6 }}>
          <p style={titre}>Accès</p>
          {c.actif ? (
            confirmeDesactiver ? (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                <button type="button" className="v3-btn v3-btn-ghost" onClick={() => setConfirmeDesactiver(false)}>Annuler</button>
                <button type="button" className="v3-btn" style={{ background: "#C1272D", color: "#fff" }} disabled={pending} onClick={() => run(() => changerActifAction(c.id, false))}>Confirmer</button>
              </div>
            ) : (
              <button type="button" className="v3-btn v3-btn-ghost" style={{ color: "#C1272D" }} onClick={() => setConfirmeDesactiver(true)}>Désactiver le compte</button>
            )
          ) : (
            <button type="button" className="v3-btn v3-btn-primary" disabled={pending} onClick={() => run(() => changerActifAction(c.id, true))}>Réactiver le compte</button>
          )}
          <p style={{ margin: 0, fontSize: 11.5, color: MUTED }}>Un compte désactivé ne peut plus se connecter. Ses données sont conservées.</p>
        </section>
      ) : null}
    </Feuille>
  );
}
