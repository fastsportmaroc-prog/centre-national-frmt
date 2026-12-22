"use client";

import { AuthProvider } from "@/components/auth/AuthProvider";
import { AuthGate } from "@/components/auth/AuthGate";
import type { AuthUser } from "@/lib/types/auth";
import type { V3AccesClient } from "@/v3/lib/modules";
import type { V3Role } from "@/v3/lib/roles";
import { AccesProvider } from "./AccesProvider";
import { MobileViewportFix } from "./MobileViewportFix";
import { PwaInstallBanner } from "./PwaInstallBanner";
import { V3Shell } from "./V3Shell";

type Props = {
  children: React.ReactNode;
  initialUser: AuthUser | null;
  role: V3Role;
  acces: V3AccesClient | null;
};

export function V3LayoutClient({ children, initialUser, role, acces }: Props) {
  return (
    <AuthProvider initialUser={initialUser}>
      <AuthGate>
        <AccesProvider acces={acces}>
          <MobileViewportFix />
          <V3Shell role={role} acces={acces}>
            {children}
            {initialUser ? <PwaInstallBanner /> : null}
          </V3Shell>
        </AccesProvider>
      </AuthGate>
    </AuthProvider>
  );
}
