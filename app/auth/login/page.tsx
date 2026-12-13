import { redirect } from "next/navigation";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { isProductionRuntime } from "@/lib/env/runtime";
import { getSupabasePublicEnv, isSupabaseConfigured } from "@/lib/supabase/config";
import { v3PostLoginPath } from "@/v3/lib/roles.server";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const user = await getAuthUserFromServer();
  if (user) {
    redirect(v3PostLoginPath());
  }

  const configured = isSupabaseConfigured();
  const isProd = isProductionRuntime();
  let projectRef: string | undefined;
  if (!isProd && configured) {
    try {
      projectRef = new URL(getSupabasePublicEnv().url).hostname.split(".")[0];
    } catch {
      projectRef = undefined;
    }
  }

  return <LoginScreen configured={configured} projectRef={projectRef} />;
}
