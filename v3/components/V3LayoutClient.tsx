"use client";

import { AuthProvider } from "@/components/auth/AuthProvider";
import { AuthGate } from "@/components/auth/AuthGate";
import type { AuthUser } from "@/lib/types/auth";
import type { V3Role } from "@/v3/lib/roles";
import { PwaInstallBanner } from "./PwaInstallBanner";
import { V3Shell } from "./V3Shell";

type Props = {
  children: React.ReactNode;
  initialUser: AuthUser | null;
  role: V3Role;
};

export function V3LayoutClient({ children, initialUser, role }: Props) {
  return (
    <AuthProvider initialUser={initialUser}>
      <AuthGate>
        <V3Shell role={role}>
          {children}
          {initialUser ? <PwaInstallBanner /> : null}
        </V3Shell>
      </AuthGate>
    </AuthProvider>
  );
}
