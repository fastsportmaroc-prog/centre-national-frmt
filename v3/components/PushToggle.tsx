"use client";

import { useEffect, useState } from "react";

const SW_URL = "/auth/push/sw.js";
const SCOPE = "/auth/push/";

function cleVersOctets(base64: string): Uint8Array {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function attendreActif(reg: ServiceWorkerRegistration): Promise<void> {
  if (reg.active) return;
  const sw = reg.installing ?? reg.waiting;
  if (!sw) return;
  await new Promise<void>((resolve) => {
    sw.addEventListener("statechange", () => {
      if (sw.state === "activated") resolve();
    });
    window.setTimeout(resolve, 5000);
  });
}

type Etat = "inconnu" | "nonsupporte" | "inactif" | "actif" | "refuse";

/** Bouton 🔔 : active les notifications push du téléphone (récap du programme de demain à 20h). */
export function PushToggle() {
  const [etat, setEtat] = useState<Etat>("inconnu");
  const [ouvert, setOuvert] = useState(false);
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setEtat("nonsupporte");
        return;
      }
      if (Notification.permission === "denied") {
        setEtat("refuse");
        return;
      }
      const reg = await navigator.serviceWorker.getRegistration(SCOPE);
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      setEtat(sub && Notification.permission === "granted" ? "actif" : "inactif");
    })().catch(() => setEtat("inactif"));
  }, []);

  async function activer() {
    setPending(true);
    setMsg(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setEtat(permission === "denied" ? "refuse" : "inactif");
        setMsg("Autorisation refusée. Active les notifications pour CNE Planning dans les réglages du téléphone.");
        return;
      }
      const reg = await navigator.serviceWorker.register(SW_URL, { scope: SCOPE });
      await attendreActif(reg);
      const { publicKey, error } = await fetch("/auth/push/key").then((r) => r.json());
      if (!publicKey) throw new Error(error ?? "Clé indisponible.");
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: cleVersOctets(publicKey) as BufferSource,
        }));
      const res = await fetch("/auth/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error ?? "Enregistrement impossible.");
      setEtat("actif");
      setMsg("Notifications activées ✓ Récap du programme de demain chaque soir à 20h.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
    }
  }

  async function tester() {
    setPending(true);
    setMsg(null);
    try {
      const res = await fetch("/auth/push/test", { method: "POST" }).then((r) => r.json());
      setMsg(res.ok ? "Test envoyé ✓ (programme de demain)" : res.error ?? "Échec de l'envoi.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
    }
  }

  if (etat === "inconnu") return null;

  return (
    <div style={{ position: "relative" }}>
      <button
        type="button"
        className="v3-btn v3-btn-ghost v3-push-btn"
        aria-label="Notifications sur le téléphone"
        onClick={() => setOuvert((v) => !v)}
      >
        {etat === "actif" ? "📲" : "🔕"}
      </button>
      {ouvert ? <div className="v3-pop-backdrop" onClick={() => setOuvert(false)} aria-hidden="true" /> : null}
      {ouvert ? (
        <div className="v3-push-panel" role="dialog" aria-label="Notifications sur le téléphone">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <p style={{ fontWeight: 700, margin: 0 }}>Notifications sur le téléphone</p>
            <button type="button" className="v3-pop-close" onClick={() => setOuvert(false)} aria-label="Fermer">✕</button>
          </div>
          {etat === "nonsupporte" ? (
            <p style={{ margin: 0 }}>
              Sur iPhone : ouvre l&apos;app depuis l&apos;icône de l&apos;écran d&apos;accueil (Partager → « Sur
              l&apos;écran d&apos;accueil »), puis reviens ici.
            </p>
          ) : etat === "refuse" ? (
            <p style={{ margin: 0 }}>Notifications bloquées : autorise CNE Planning dans les réglages du téléphone.</p>
          ) : etat === "actif" ? (
            <>
              <p style={{ margin: 0 }}>✓ Actives — programme de demain chaque soir à 20h.</p>
              <button type="button" className="v3-btn" disabled={pending} onClick={() => void tester()}>
                {pending ? "Envoi…" : "Envoyer un test maintenant"}
              </button>
            </>
          ) : (
            <button type="button" className="v3-btn v3-btn-primary" disabled={pending} onClick={() => void activer()}>
              {pending ? "Activation…" : "Activer les notifications"}
            </button>
          )}
          {msg ? <p style={{ margin: 0, color: "#374151" }}>{msg}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
