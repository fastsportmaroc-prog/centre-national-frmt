"use client";

import { useEffect, useState } from "react";

const LATER_KEY = "v3-pwa-later-until";
const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;

type PromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

export function PwaInstallBanner() {
  const [visible, setVisible] = useState(false);
  const [ios, setIos] = useState(false);
  const [promptEvent, setPromptEvent] = useState<PromptEvent | null>(null);

  useEffect(() => {
    function setupServiceWorker() {
      if (!("serviceWorker" in navigator)) return;
      try {
        if (process.env.NODE_ENV === "production") {
          void navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
            console.warn(error);
          });
          return;
        }
        void navigator.serviceWorker.getRegistrations().then((registrations) => {
          registrations.forEach((registration) => {
            void registration.unregister().catch((error: unknown) => {
              console.warn(error);
            });
          });
        }).catch((error: unknown) => {
          console.warn(error);
        });
      } catch (error) {
        console.warn(error);
      }
    }

    if (document.readyState === "complete") {
      setupServiceWorker();
    } else {
      window.addEventListener("load", setupServiceWorker, { once: true });
    }

    const mobile = window.matchMedia("(max-width: 899px)").matches;
    const laterUntil = Number(window.localStorage.getItem(LATER_KEY) ?? "0");
    function onPrompt(event: Event) {
      event.preventDefault();
      setPromptEvent(event as PromptEvent);
      setVisible(true);
    }
    if (mobile && !isStandalone() && laterUntil <= Date.now()) {
      setIos(isIos());
      setVisible(true);
      window.addEventListener("beforeinstallprompt", onPrompt);
    }
    return () => {
      window.removeEventListener("load", setupServiceWorker);
      window.removeEventListener("beforeinstallprompt", onPrompt);
    };
  }, []);

  function later() {
    window.localStorage.setItem(LATER_KEY, String(Date.now() + SEVEN_DAYS));
    setVisible(false);
  }

  async function install() {
    if (!promptEvent) return;
    await promptEvent.prompt();
    await promptEvent.userChoice;
    setPromptEvent(null);
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <div className="v3-pwa" role="dialog" aria-label="Installer CNE Planning">
      {ios ? (
        <p>
          <span className="v3-pwa-share" aria-hidden>
            ⎋
          </span>
          Touchez Partager puis « Sur l&apos;écran d&apos;accueil »
        </p>
      ) : (
        <button type="button" className="v3-btn v3-btn-primary" onClick={() => void install()} disabled={!promptEvent}>
          📲 Ajouter CNE Planning à l&apos;écran d&apos;accueil
        </button>
      )}
      <button type="button" className="v3-btn v3-btn-ghost" onClick={later}>
        Plus tard
      </button>
    </div>
  );
}
