"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { LogoPlaceholder } from "@/components/brand/LogoPlaceholder";
import { v3NavForRole, v3NavFromAcces } from "@/v3/lib/nav";
import { v3PeutClient, type V3AccesClient } from "@/v3/lib/modules";
import { V3_ROLE_LABELS, type V3Role } from "@/v3/lib/roles";
import { v3EstProprietaire } from "@/v3/lib/admins";
import { v3NomLibre } from "@/v3/lib/format";
import { NotificationBell } from "./NotificationBell";
import { PushToggle } from "./PushToggle";

export function V3Shell({ children, role, acces }: { children: React.ReactNode; role: V3Role; acces: V3AccesClient | null }) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const items = acces ? v3NavFromAcces(acces) : v3NavForRole(role);
  const brut = user?.fullName?.trim() || "";
  // Nom affiché en écriture professionnelle (« Prénom NOM ») ; l'adresse e-mail reste telle quelle.
  const name = brut && !brut.includes("@") && /\s/.test(brut) ? v3NomLibre(brut) || brut : brut || user?.email || "Compte";
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [menuCompte, setMenuCompte] = useState(false);
  const [menuRubriques, setMenuRubriques] = useState(false);

  useEffect(() => {
    setPendingHref(null);
    setMenuCompte(false);
    setMenuRubriques(false);
  }, [pathname]);

  // Barre du bas : si le compte a beaucoup de rubriques, seules Effectif, Programme et Compétition restent
  // visibles ; les autres passent dans un menu déroulant « Rubriques ».
  const barre = items.filter((i) => !i.horsBarre);
  const FIXES = ["/v3/presence", "/v3/programme", "/v3/competition"];
  const compact = barre.length > 5;
  const barreFixes = compact ? barre.filter((i) => FIXES.includes(i.href)) : barre;
  const barreMenu = compact ? barre.filter((i) => !FIXES.includes(i.href)) : [];
  const menuActif = barreMenu.some((i) => isActiveHref(i.href));
  function isActiveHref(href: string) {
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  useEffect(() => {
    if (!menuCompte) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuCompte(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuCompte]);

  const isActive = (href: string) =>
    pendingHref ? pendingHref === href : pathname === href || pathname.startsWith(`${href}/`);

  const onNav = (href: string) => {
    if (pathname !== href) setPendingHref(href);
  };

  return (
    <div className="v3-app">
      <div className="v3-shell">
        <aside className="v3-side">
          <div className="v3-brand mb-4 px-2">
            <LogoPlaceholder size="xs" />
            <div>
              <p className="v3-brand-title">CNE Planning</p>
              <p className="v3-brand-sub">V3 — web</p>
            </div>
          </div>
          {items.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch
                onClick={() => onNav(item.href)}
                data-active={active ? "true" : "false"}
              >
                <span>{item.emoji}</span>
                {item.label}
              </Link>
            );
          })}
          <button type="button" className="v3-btn v3-btn-ghost mt-auto" onClick={() => void logout()}>
            Déconnexion
          </button>
        </aside>

        <div className="min-w-0 flex-1">
          <div className="v3-main">
            <header className="v3-topbar">
              <div className="v3-brand v3-topbar-brand">
                <LogoPlaceholder size="xs" className="v3-mobile-only" />
                <div className="min-w-0">
                  <p className="v3-brand-title v3-topbar-name" title={name}>{name}</p>
                  <p className="v3-brand-sub v3-topbar-sub">
                    <span className="v3-mobile-only">{V3_ROLE_LABELS[role]} · CNE</span>
                    <span className="v3-desktop-only">Centre National — CNE Planning</span>
                  </p>
                </div>
              </div>
              <div className="v3-topbar-actions flex shrink-0 items-center gap-2">
                {role !== "consultation" && (!acces || v3PeutClient(acces, "programme")) ? <NotificationBell /> : null}
                <PushToggle />
                {v3EstProprietaire(user?.email) ? (
                  <Link href="/v3/parametres" prefetch onClick={() => onNav("/v3/parametres")} className="v3-icon-btn v3-desktop-only" aria-label="Paramètres" title="Paramètres — comptes et autorisations">
                    ⚙️
                  </Link>
                ) : null}
                <span className="v3-role-pill v3-desktop-only">{V3_ROLE_LABELS[role]}</span>
                <div className="relative v3-mobile-only">
                  <button
                    type="button"
                    className="v3-icon-btn v3-compte-btn"
                    aria-label="Mon compte"
                    aria-expanded={menuCompte}
                    onClick={() => setMenuCompte((v) => !v)}
                  >
                    ☰
                  </button>
                  {menuCompte ? <div className="v3-pop-backdrop" onClick={() => setMenuCompte(false)} aria-hidden="true" /> : null}
                  {menuCompte ? (
                    <div className="v3-push-panel v3-compte-panel" role="dialog" aria-label="Mon compte">
                      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                        <div style={{ minWidth: 0 }}>
                          <p style={{ margin: 0, fontWeight: 800, overflowWrap: "anywhere" }}>{name}</p>
                          {user?.email && user.email !== name ? (
                            <p style={{ margin: 0, fontSize: 12.5, color: "var(--v3-muted)", overflowWrap: "anywhere" }}>{user.email}</p>
                          ) : null}
                          <span className="v3-role-pill" style={{ display: "inline-block", marginTop: 6 }}>{V3_ROLE_LABELS[role]}</span>
                        </div>
                        <button type="button" className="v3-pop-close" onClick={() => setMenuCompte(false)} aria-label="Fermer">✕</button>
                      </div>
                      {items
                        .filter((i) => i.horsBarre)
                        .map((i) => (
                          <Link key={i.href} href={i.href} prefetch onClick={() => onNav(i.href)} className="v3-btn v3-btn-ghost v3-compte-item">
                            {i.emoji} {i.label}
                          </Link>
                        ))}
                      {v3EstProprietaire(user?.email) ? (
                        <Link href="/v3/parametres" prefetch onClick={() => onNav("/v3/parametres")} className="v3-btn v3-btn-ghost v3-compte-item">
                          ⚙️ Paramètres — comptes et autorisations
                        </Link>
                      ) : null}
                      <button type="button" className="v3-btn v3-btn-ghost v3-compte-item v3-compte-sortir" onClick={() => void logout()}>
                        ⎋ Se déconnecter
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            </header>
            {children}
          </div>
        </div>
      </div>

      {pendingHref ? <div className="v3-progress" aria-hidden="true" /> : null}
      {menuRubriques ? <div className="v3-pop-backdrop" onClick={() => setMenuRubriques(false)} aria-hidden="true" /> : null}
      {menuRubriques && barreMenu.length > 0 ? (
        <div className="v3-rub-panel" role="menu" aria-label="Rubriques">
          {barreMenu.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              prefetch
              role="menuitem"
              onClick={() => onNav(item.href)}
              data-active={isActive(item.href) ? "true" : "false"}
            >
              <span>{item.emoji}</span> {item.label}
            </Link>
          ))}
        </div>
      ) : null}
      <nav className="v3-nav" aria-label="Navigation CNE">
        {barreFixes.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch
              onClick={() => onNav(item.href)}
              data-active={active ? "true" : "false"}
            >
              <span className="v3-nav-emoji">{item.emoji}</span>
              <span className="v3-nav-label">{compact ? item.court ?? item.label : item.label}</span>
            </Link>
          );
        })}
        {compact && barreMenu.length > 0 ? (
          <button
            type="button"
            className="v3-nav-more"
            aria-expanded={menuRubriques}
            data-active={menuActif || menuRubriques ? "true" : "false"}
            onClick={() => setMenuRubriques((v) => !v)}
          >
            <span className="v3-nav-emoji">{menuRubriques ? "✕" : "☰"}</span>
            <span className="v3-nav-label">Rubriques</span>
          </button>
        ) : null}
      </nav>
    </div>
  );
}
