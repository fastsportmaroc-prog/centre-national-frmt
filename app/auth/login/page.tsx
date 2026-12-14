import { redirect } from "next/navigation";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { isProductionRuntime } from "@/lib/env/runtime";
import { getSupabasePublicEnv, isSupabaseConfigured } from "@/lib/supabase/config";
import { v3PostLoginPath } from "@/v3/lib/roles.server";

export const dynamic = "force-dynamic";

const MOBILE_LOGIN_CSS = `
@media (max-width: 1023px) {
  .login-v3-hero, .login-v3-footer, .login-v3-dev, .login-v3-tabs, .login-v3-card-sub { display: none !important; }
  .login-v3-grid { min-height: 100dvh !important; display: flex !important; flex-direction: column !important; }
  .login-v3-panel { flex: 1 !important; min-height: 100dvh !important; padding: 24px 18px !important; align-items: center !important; }
  .login-v3-mobile-brand { margin-bottom: 18px !important; }
  .login-v3-mobile-brand .login-v3-logo-plaque { margin-bottom: 10px !important; }
  .login-v3-federation-sm { font-size: 12px !important; }
  .login-v3-mobile-brand::after { content: "Centre National"; display: block; margin-top: 6px; font-size: 20px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; color: var(--frmt-green, #0b6b3a); }
  .login-v3-card-head { padding-top: 18px !important; padding-bottom: 6px !important; }
  .login-v3-form { padding: 8px 20px 22px !important; }
  .login-v3-form form > * + * { margin-top: 14px !important; }
}
`;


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

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: MOBILE_LOGIN_CSS }} />
      <script
        dangerouslySetInnerHTML={{
          __html: 'try{sessionStorage.setItem("v3_after_login","1")}catch(e){}document.cookie="v3_after_login=; path=/; max-age=0";',
        }}
      />
      <LoginScreen configured={configured} projectRef={projectRef} />
    </>
  );
}
