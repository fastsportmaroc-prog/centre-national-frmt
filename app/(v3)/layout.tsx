import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { V3LayoutClient } from "@/v3/components/V3LayoutClient";
import { v3RoleFromSession } from "@/v3/lib/roles.server";
import "@/v3/styles.css";

export const dynamic = "force-dynamic";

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
  const initialUser = await getAuthUserFromServer();
  const role = await v3RoleFromSession(initialUser);
  return (
    <V3LayoutClient initialUser={initialUser} role={role}>
      {children}
    </V3LayoutClient>
  );
}
