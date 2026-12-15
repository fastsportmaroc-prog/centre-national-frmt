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
import { NotificationBell } from "./NotificationBell";
import { PushToggle } from "./PushToggle";

export function V3Shell({ children, role, acces }: { children: React.ReactNode; role: V3Role; acces: V3AccesClient | null }) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const items = acces ? v3NavFromAcces(acces) : v3NavForRole(role);
  const name = user?.fullName || user?.email || "Compte";
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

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
              <div className="v3-brand">
                <LogoPlaceholder size="xs" className="md:hidden" />
                <div className="min-w-0">
                  <p className="v3-brand-title truncate">{name}</p>
                  <p className="v3-brand-sub truncate">Centre National — CNE Planning</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {role !== "consultation" && (!acces || v3PeutClient(acces, "programme")) ? <NotificationBell /> : null}
                <PushToggle />
                {v3EstProprietaire(user?.email) ? (
                  <Link href="/v3/parametres" prefetch onClick={() => onNav("/v3/parametres")} className="v3-icon-btn" aria-label="Paramètres" title="Paramètres — comptes et autorisations">
                    ⚙️
                  </Link>
                ) : null}
                <span className="v3-role-pill">{V3_ROLE_LABELS[role]}</span>
                <button type="button" className="v3-btn v3-btn-ghost md:hidden" onClick={() => void logout()}>
                  Sortir
                </button>
              </div>
            </header>
            {children}
          </div>
        </div>
      </div>

      {pendingHref ? <div className="v3-progress" aria-hidden="true" /> : null}
      <nav className="v3-nav" aria-label="Navigation CNE">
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
              <span className="v3-nav-emoji">{item.emoji}</span>
              <span className="v3-nav-label">{items.length > 5 ? item.court ?? item.label : item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
