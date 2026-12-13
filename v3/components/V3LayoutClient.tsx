"use client";

import { AuthProvider } from "@/components/auth/AuthProvider";
import { AuthGate } from "@/components/auth/AuthGate";
import type { AuthUser } from "@/lib/types/auth";
import { V3Shell } from "./V3Shell";

type Props = {
  children: React.ReactNode;
  initialUser: AuthUser | null;
};

export function V3LayoutClient({ children, initialUser }: Props) {
  return (
    <AuthProvider initialUser={initialUser}>
      <AuthGate>
        <V3Shell>{children}</V3Shell>
      </AuthGate>
    </AuthProvider>
  );
}
