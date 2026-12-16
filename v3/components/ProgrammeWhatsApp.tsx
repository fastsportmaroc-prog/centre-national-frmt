"use client";

import { useEffect, useMemo, useState } from "react";
import type { V3SeanceView } from "@/v3/lib/programme-types";
import { v3NomComplet } from "@/v3/lib/format";
import { v3MessageWhatsApp, v3ProgrammeModifie } from "@/v3/lib/whatsapp-programme";

const VERT = "#25D366";

function LogoWhatsApp({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91A9.85 9.85 0 0 0 12.04 2Zm0 18.15h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.24 8.24 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24a8.24 8.24 0 0 1 8.24 8.25c0 4.54-3.7 8.23-8.24 8.23Zm4.52-6.17c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.17.24-.64.8-.78.97-.14.17-.29.18-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.15.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.42h-.48a.92.92 0 0 0-.66.31c-.23.25-.87.85-.87 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.24 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.15-1.18-.06-.1-.22-.16-.47-.29Z" />
    </svg>
  );
}

type Props = {
  jour: string;
  semaine: string[];
  seances: V3SeanceView[];
};

/** Partage du programme sur WhatsApp (gratuit : lien wa.me + copier + partage natif). */
export function ProgrammeWhatsApp({ jour, semaine, seances }: Props) {
  const [ouvert, setOuvert] = useState(false);
  const [mode, setMode] = useState<"jour" | "semaine">("jour");
  const [joueurIds, setJoueurIds] = useState<string[]>([]);
  const [misAJour, setMisAJour] = useState(false);
  const [texte, setTexte] = useState("");
  const [edite, setEdite] = useState(false);
  const [info, setInfo] = useState<string | null>(null);

  const jours = mode === "jour" ? [jour] : semaine;
  const joueursScope = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of seances) {
      if (s.annulee || !jours.includes(s.dateSeance)) continue;
      for (const j of s.joueurs) map.set(j.id, v3NomComplet(j.prenom, j.nom));
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], "fr"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seances, mode, jour, semaine]);

  const genere = useMemo(
    () => v3MessageWhatsApp({ mode, jour, semaine, seances, joueurIds, misAJour }),
    [mode, jour, semaine, seances, joueurIds, misAJour]
  );

  useEffect(() => {
    if (!edite) setTexte(genere);
  }, [genere, edite]);

  function ouvrir() {
    setMode("jour");
    setJoueurIds([]);
    setMisAJour(v3ProgrammeModifie(seances, [jour]));
    setEdite(false);
    setInfo(null);
    setOuvert(true);
  }

  async function copier() {
    try {
      await navigator.clipboard.writeText(texte);
      setInfo("Programme copié ✓ Colle-le dans le groupe « CNE Joueurs 🇲🇦 ».");
    } catch {
      setInfo("Copie impossible : sélectionne le texte et copie-le manuellement.");
    }
  }

  function whatsapp() {
    window.open(`https://wa.me/?text=${encodeURIComponent(texte)}`, "_blank", "noopener");
    setInfo("Dans WhatsApp, choisis le groupe « CNE Joueurs 🇲🇦 » puis envoie.");
  }

  async function partageNatif() {
    try {
      await navigator.share({ text: texte });
    } catch {
      /* annulé */
    }
  }

  const chip = (actif: boolean): React.CSSProperties => ({
    border: `1px solid ${actif ? VERT : "#d1d5db"}`,
    background: actif ? "#e8f9ef" : "#fff",
    color: "#111827",
    borderRadius: 999,
    padding: "6px 10px",
    fontSize: 13,
    fontWeight: actif ? 700 : 500,
  });

  return (
    <>
      <button
        type="button"
        className="v3-btn v3-btn-compact"
        style={{ background: VERT, color: "#fff", border: 0, display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700 }}
        onClick={ouvrir}
      >
        <LogoWhatsApp /> Partager le programme
      </button>

      {ouvert ? (
        <div className="v3-panel-backdrop" onClick={() => setOuvert(false)}>
          <div
            className="v3-sheet"
            style={{ display: "grid", gap: 12, maxHeight: "88vh", overflowY: "auto" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <p className="v3-h1" style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ color: VERT }}>
                  <LogoWhatsApp size={22} />
                </span>
                Partager le programme
              </p>
              <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setOuvert(false)}>
                Fermer
              </button>
            </div>

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button type="button" style={chip(mode === "jour")} onClick={() => { setMode("jour"); setEdite(false); setJoueurIds([]); setMisAJour(v3ProgrammeModifie(seances, [jour])); }}>
                Journée
              </button>
              <button type="button" style={chip(mode === "semaine")} onClick={() => { setMode("semaine"); setEdite(false); setJoueurIds([]); setMisAJour(v3ProgrammeModifie(seances, semaine)); }}>
                Semaine
              </button>
              <label style={{ ...chip(misAJour), display: "inline-flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={misAJour} onChange={(e) => { setMisAJour(e.target.checked); setEdite(false); }} />
                ⚠️ Mis à jour
              </label>
            </div>

            {joueursScope.length > 1 ? (
              <div style={{ display: "grid", gap: 6 }}>
                <p className="v3-label" style={{ margin: 0 }}>
                  Groupe d&apos;entraînement {joueurIds.length ? `(${joueurIds.length})` : "(tous)"}
                </p>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button type="button" style={chip(!joueurIds.length)} onClick={() => { setJoueurIds([]); setEdite(false); }}>
                    Tous
                  </button>
                  {joueursScope.map(([id, nom]) => (
                    <button
                      key={id}
                      type="button"
                      style={chip(joueurIds.includes(id))}
                      onClick={() => {
                        setEdite(false);
                        setJoueurIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
                      }}
                    >
                      {nom}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div style={{ display: "grid", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <p className="v3-label" style={{ margin: 0 }}>Aperçu (modifiable)</p>
                {edite ? (
                  <button type="button" className="v3-btn v3-btn-ghost v3-btn-compact" onClick={() => setEdite(false)}>
                    Régénérer
                  </button>
                ) : null}
              </div>
              <textarea
                className="v3-input"
                value={texte}
                onChange={(e) => {
                  setTexte(e.target.value);
                  setEdite(true);
                }}
                rows={14}
                style={{ fontFamily: "inherit", fontSize: 14, lineHeight: 1.45, whiteSpace: "pre-wrap", minHeight: 260 }}
              />
            </div>

            <div style={{ display: "grid", gap: 8 }}>
              <button
                type="button"
                className="v3-btn"
                style={{ background: VERT, color: "#fff", border: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, fontWeight: 700 }}
                onClick={whatsapp}
              >
                <LogoWhatsApp /> Partager sur WhatsApp
              </button>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="v3-btn v3-btn-ghost" style={{ flex: 1 }} onClick={() => void copier()}>
                  📋 Copier le programme
                </button>
                {typeof navigator !== "undefined" && "share" in navigator ? (
                  <button type="button" className="v3-btn v3-btn-ghost" style={{ flex: 1 }} onClick={() => void partageNatif()}>
                    ↗︎ Autres apps
                  </button>
                ) : null}
              </div>
              <p className="v3-lead" style={{ margin: 0, fontSize: 13 }}>
                {info ?? "WhatsApp s'ouvre avec le message prêt : choisis le groupe « CNE Joueurs 🇲🇦 »."}
              </p>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
