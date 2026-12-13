import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { V3LayoutClient } from "@/v3/components/V3LayoutClient";
import "@/v3/styles.css";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "CNE Planning",
  description: "Programme, terrains, hébergement et restauration — Centre National FRMT",
};

export default async function V3RootLayout({ children }: { children: React.ReactNode }) {
  const initialUser = await getAuthUserFromServer();
  return <V3LayoutClient initialUser={initialUser}>{children}</V3LayoutClient>;
}
