"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { majContactAction, majPhotoAction } from "@/v3/lib/joueur-actions";
import { JR_BASE, jrDate, type ProfilJoueur as Profil } from "@/v3/lib/joueur-types";

function masque(v: string | null) {
  if (!v) return "—";
  return v.length <= 4 ? "••••" : `${"•".repeat(v.length - 3)}${v.slice(-3)}`;
}

function MotDePasse() {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; texte: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="jr-card"
      onSubmit={(e) => {
        e.preventDefault();
        if (a.length < 8) return setMsg({ ok: false, texte: "8 caractères minimum." });
        if (a !== b) return setMsg({ ok: false, texte: "Les deux mots de passe ne sont pas identiques." });
        start(async () => {
          try {
            const sb = createSupabaseBrowserClient();
            if (!sb) return setMsg({ ok: false, texte: "Service indisponible." });
            const { error } = await sb.auth.updateUser({ password: a });
            if (error) setMsg({ ok: false, texte: error.message });
            else {
              setMsg({ ok: true, texte: "Mot de passe modifié." });
              setA("");
              setB("");
            }
          } catch {
            setMsg({ ok: false, texte: "Connexion perdue : mot de passe non modifié. Réessayez." });
          }
        });
      }}
    >
      <h2>Mot de passe</h2>
      <label className="jr-field">Nouveau mot de passe<input type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} /></label>
      <label className="jr-field">Confirmer<input type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} /></label>
      <button type="submit" className="jr-btn sec" disabled={pending || !a}>Changer mon mot de passe</button>
      {msg ? <p className={msg.ok ? "jr-ok" : "jr-err"} style={{ marginTop: 8 }}>{msg.texte}</p> : null}
    </form>
  );
}

export function ProfilJoueurView({ p }: { p: Profil }) {
  const router = useRouter();
  const [tel, setTel] = useState(p.telephone ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; texte: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="jr-page">
      <h1 className="jr-titre">Mon profil</h1>
      <div className="jr-card" style={{ display: "flex", gap: 12, alignItems: "center" }}>
        {p.photoUrl ? <img src={p.photoUrl} alt="" className="jr-avatar" style={{ width: 72, height: 72 }} /> : <div className="jr-avatar" style={{ width: 72, height: 72 }}>{p.prenom[0]}{p.nom[0]}</div>}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            start(async () => {
              const r = await majPhotoAction(fd);
              setMsg({ ok: r.ok, texte: r.ok ? "Photo mise à jour." : r.error ?? "Erreur" });
              if (r.ok) router.refresh();
            });
          }}
        >
          <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required style={{ fontSize: ".8rem", maxWidth: 200 }} />
          <button type="submit" className="jr-btn sec" disabled={pending} style={{ marginTop: 6 }}>Changer la photo</button>
        </form>
      </div>

      <div className="jr-card">
        <h2>Informations officielles</h2>
        <p className="jr-sub">Lecture seule. Pour toute correction, faites une <Link href={`${JR_BASE}/demandes?nouvelle=profil`} style={{ color: "#006233", fontWeight: 600 }}>demande de modification</Link> : elle est vérifiée par la logistique.</p>
        {[
          ["Nom", `${p.prenom} ${p.nom.toUpperCase()}`],
          ["Naissance", p.dateNaissance ? jrDate(p.dateNaissance) : "—"],
          ["Catégorie", p.categorie ?? "—"],
          ["Club", p.club ?? "—"],
          ["N° de licence", p.licence ?? "—"],
          ["Passeport", masque(p.passeport)],
        ].map(([k, v]) => (
          <div key={k} className="jr-row"><span className="jr-sub" style={{ width: 110 }}>{k}</span><b>{v}</b></div>
        ))}
        {p.mineur ? <p className="jr-sub" style={{ marginTop: 8 }}>🔒 Vos données de mineur sont protégées : seules la logistique et le staff autorisé y ont accès.</p> : null}
      </div>

      <div className="jr-card">
        <h2>Coordonnées</h2>
        <div className="jr-row"><span className="jr-sub" style={{ width: 110 }}>E-mail</span><b>{p.email ?? "—"}</b></div>
        <label className="jr-field" style={{ marginTop: 8 }}>
          Téléphone
          <input value={tel} onChange={(e) => setTel(e.target.value)} inputMode="tel" />
        </label>
        <button
          type="button"
          className="jr-btn"
          disabled={pending || tel.trim() === (p.telephone ?? "")}
          onClick={() =>
            start(async () => {
              const r = await majContactAction(tel);
              setMsg({ ok: r.ok, texte: r.ok ? "Coordonnées enregistrées." : r.error ?? "Erreur" });
              if (r.ok) router.refresh();
            })
          }
        >
          Enregistrer
        </button>
        {msg ? <p className={msg.ok ? "jr-ok" : "jr-err"} style={{ marginTop: 8 }}>{msg.texte}</p> : null}
      </div>
      <MotDePasse />
    </div>
  );
}
