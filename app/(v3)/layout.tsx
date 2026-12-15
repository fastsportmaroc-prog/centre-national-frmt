import { V3LayoutClient } from "@/v3/components/V3LayoutClient";
import { v3GetRole, v3GetUser } from "@/v3/lib/session.server";
import { v3GetAcces } from "@/v3/lib/acces.server";
import "@/v3/styles.css";

export const dynamic = "force-dynamic";

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover" as const,
  themeColor: "#006233",
};

export const metadata = {
  title: "CNE Planning",
  description: "Programme, terrains, hébergement et restauration — Centre National FRMT",
  applicationName: "CNE Planning",
  appleWebApp: {
    capable: true,
    title: "CNE Planning",
    statusBarStyle: "default" as const,
  },
  icons: {
    apple: "/icons/apple-touch-icon.png",
  },
};

export default async function V3RootLayout({ children }: { children: React.ReactNode }) {
  const [initialUser, role, acces] = await Promise.all([v3GetUser(), v3GetRole(), v3GetAcces()]);
  return (
    <V3LayoutClient initialUser={initialUser} role={role} acces={initialUser ? { proprietaire: acces.proprietaire, perms: acces.perms } : null}>
      {children}
    </V3LayoutClient>
  );
}
