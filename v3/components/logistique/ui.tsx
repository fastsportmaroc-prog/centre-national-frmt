"use client";

import type { CSSProperties, ReactNode } from "react";
import { LOG_STATUT_COULEURS, LOG_STATUT_LABELS, type LogStatutAffiche } from "@/v3/lib/logistique-types";

export const VERT = "#006233";
export const ROUGE = "#c1272d";
export const MUTED = "#5b6b7a";
export const LINE = "#e4e9e4";

export const carte: CSSProperties = {
  background: "#fff",
  border: `1px solid ${LINE}`,
  borderRadius: 16,
  padding: 14,
  minWidth: 0,
};

export function StatutChip({ statut }: { statut: LogStatutAffiche }) {
  const c = LOG_STATUT_COULEURS[statut];
  return (
    <span className="lg-chip" style={{ background: c.bg, color: c.fg }}>
      {LOG_STATUT_LABELS[statut]}
    </span>
  );
}

export function SourceChip({ source }: { source: string }) {
  const map: Record<string, [string, string, string]> = {
    lettre: ["Lettre", "#e8f5ee", VERT],
    billet: ["Billet", "#e0f2fe", "#0369a1"],
    manuel: ["Manuel", "#f1f5f9", "#475569"],
  };
  const [t, bg, fg] = map[source] ?? [source, "#f1f5f9", "#475569"];
  return (
    <span className="lg-chip" style={{ background: bg, color: fg }}>
      {t}
    </span>
  );
}

function initiales(nom: string): string {
  return nom
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function Avatar({ nom, photoUrl, type, size = 34 }: { nom: string; photoUrl?: string | null; type?: "joueur" | "staff"; size?: number }) {
  if (photoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={photoUrl} alt="" loading="lazy" className="lg-avatar" style={{ width: size, height: size }} />;
  }
  return (
    <span className={`lg-avatar lg-avatar-txt ${type === "joueur" ? "is-joueur" : "is-staff"}`} style={{ width: size, height: size, fontSize: size / 2.8 }}>
      {initiales(nom)}
    </span>
  );
}

export function Kpi({ label, valeur, detail, ton, onClick }: { label: string; valeur: string | number; detail?: string; ton?: "vert" | "or" | "bleu" | "rouge"; onClick?: () => void }) {
  return (
    <button type="button" className={`lg-kpi ${ton ? `is-${ton}` : ""}`} onClick={onClick} disabled={!onClick}>
      <span className="lg-kpi-label">{label}</span>
      <strong className="lg-kpi-val">{valeur}</strong>
      {detail ? <span className="lg-kpi-detail">{detail}</span> : null}
    </button>
  );
}

export function Section({ titre, action, children, vide }: { titre: string; action?: ReactNode; children?: ReactNode; vide?: string }) {
  const estVide = !children || (Array.isArray(children) && children.length === 0);
  return (
    <section style={carte} className="lg-section">
      <div className="lg-section-head">
        <p className="lg-section-titre">{titre}</p>
        {action}
      </div>
      {estVide && vide ? <p className="lg-vide">{vide}</p> : children}
    </section>
  );
}

export function Feuille({ titre, sousTitre, onClose, children, pied, large }: { titre: string; sousTitre?: string; onClose: () => void; children: ReactNode; pied?: ReactNode; large?: boolean }) {
  return (
    <div className="lg-feuille-fond" role="dialog" aria-modal="true" onClick={onClose}>
      <div className={`lg-feuille ${large ? "is-large" : ""}`} onClick={(e) => e.stopPropagation()}>
        <div className="lg-feuille-head">
          <div style={{ minWidth: 0 }}>
            <p className="lg-feuille-titre">{titre}</p>
            {sousTitre ? <p className="lg-feuille-sous">{sousTitre}</p> : null}
          </div>
          <button type="button" className="v3-pop-close" onClick={onClose} aria-label="Fermer">
            ✕
          </button>
        </div>
        <div className="lg-feuille-corps">{children}</div>
        {pied ? <div className="lg-feuille-pied">{pied}</div> : null}
      </div>
    </div>
  );
}

export function Champ({ label, children, aide }: { label: string; children: ReactNode; aide?: string }) {
  return (
    <label className="lg-champ">
      <span className="lg-champ-label">{label}</span>
      {children}
      {aide ? <span className="lg-champ-aide">{aide}</span> : null}
    </label>
  );
}

export function telechargerBase64(base64: string, filename: string, mime = "application/pdf") {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function urlBase64(base64: string, mime = "application/pdf"): string {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}
