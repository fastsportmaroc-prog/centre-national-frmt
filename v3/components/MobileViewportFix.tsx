"use client";

import { useEffect } from "react";

/**
 * Filet de sécurité iPhone : si la barre du bas (.v3-nav) se retrouve décrochée du bas de l'écran
 * (clavier fermé, barre d'adresse qui se réduit, zoom au focus…), on remet le viewport d'aplomb
 * au lieu de laisser l'app bloquée.
 */
export function MobileViewportFix() {
  useEffect(() => {
    const champActif = () => {
      const el = document.activeElement;
      return Boolean(el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
    };

    let timer: number | undefined;
    const guerir = () => {
      const nav = document.querySelector<HTMLElement>(".v3-nav");
      if (!nav || window.getComputedStyle(nav).display === "none") return;
      if (champActif()) return; // clavier ouvert : normal
      const vv = window.visualViewport;
      const bas = nav.getBoundingClientRect().bottom;
      const hauteurVue = vv ? vv.height + vv.offsetTop : window.innerHeight;
      const decroche = Math.abs(bas - hauteurVue) > 2;
      const zoome = vv ? Math.abs(vv.scale - 1) > 0.01 && vv.scale < 1.01 : false;
      if (!decroche && !zoome) return;
      // 1) recale le défilement (réinitialise le décalage du viewport visuel)
      window.scrollTo(window.scrollX, window.scrollY);
      // 2) force un recalcul de la mise en page de la barre
      nav.style.display = "none";
      void nav.offsetHeight;
      nav.style.display = "";
    };

    const planifier = (delai = 160) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(guerir, delai);
    };

    const onScroll = () => planifier(180);
    const onFocusOut = () => planifier(320);
    const onVisible = () => {
      if (document.visibilityState === "visible") planifier(120);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("orientationchange", onScroll);
    window.addEventListener("pageshow", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    document.addEventListener("focusout", onFocusOut);
    window.visualViewport?.addEventListener("resize", onScroll);
    window.visualViewport?.addEventListener("scroll", onScroll);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("orientationchange", onScroll);
      window.removeEventListener("pageshow", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
      document.removeEventListener("focusout", onFocusOut);
      window.visualViewport?.removeEventListener("resize", onScroll);
      window.visualViewport?.removeEventListener("scroll", onScroll);
    };
  }, []);

  return null;
}
