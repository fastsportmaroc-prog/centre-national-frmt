"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { mapAuthErrorMessage } from "@/lib/auth/errors";
import type { AuthFormState } from "@/lib/auth/form-state";
import { isProductionRuntime } from "@/lib/env/runtime";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { cookies } from "next/headers";
import { cookieOptionsForStay, isSupabaseAuthCookie, V3_STAY_COOKIE } from "@/lib/auth/session-persist";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getServerSupabaseEnv, validateSupabaseEnvMatch } from "@/lib/supabase/server-env";
import { v3PostLoginPath } from "@/v3/lib/roles.server";

async function applyStayConnected(stayConnected: boolean) {
  const store = await cookies();
  store.set(V3_STAY_COOKIE, stayConnected ? "1" : "0", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    ...(stayConnected ? { maxAge: 60 * 60 * 24 * 400 } : {}),
  });
  if (stayConnected) return;
  for (const cookie of store.getAll()) {
    if (!isSupabaseAuthCookie(cookie.name)) continue;
    store.set(cookie.name, cookie.value, cookieOptionsForStay({ httpOnly: true }, false));
  }
}

async function signInEmailPassword(email: string, password: string) {
  const envMismatch = validateSupabaseEnvMatch(
    getServerSupabaseEnv().url,
    getServerSupabaseEnv().anonKey
  );
  if (envMismatch) {
    return {
      error: { message: envMismatch, code: "config" } as const,
      session: null,
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { error: { message: "Supabase indisponible", code: "config" } as const, session: null };
  }

  const attempts = [email.trim(), email.trim().toLowerCase()].filter(
    (e, i, a) => a.indexOf(e) === i
  );

  for (const attemptEmail of attempts) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: attemptEmail,
      password,
    });
    if (!error && data.session) {
      await supabase.rpc("ensure_my_profile");
      return { error: null, session: data.session };
    }
    if (error) {
      const last = error;
      const retryable =
        last.message.toLowerCase().includes("invalid login") ||
        last.message.toLowerCase().includes("invalid credentials");
      if (!retryable) return { error: last, session: null };
      if (attemptEmail === attempts[attempts.length - 1]) {
        return { error: last, session: null };
      }
    }
  }

  return { error: { message: "Connexion impossible", code: "auth" }, session: null };
}

export async function loginAction(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  if (!isSupabaseConfigured()) {
    return {
      error: isProductionRuntime()
        ? "Service d'authentification indisponible. Contactez l'administrateur."
        : "Fichier .env.local manquant ou incomplet. Utilisez la clé anon eyJ… (Supabase → Settings → API).",
      message: null,
    };
  }

  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  if (!email.trim() || !password) {
    return { error: "Email et mot de passe requis.", message: null };
  }

  const { error } = await signInEmailPassword(email, password);

  if (error) {
    return {
      error: mapAuthErrorMessage(error.message, error.code),
      message: null,
    };
  }

  await applyStayConnected(formData.get("remember") === "on");
  revalidatePath("/", "layout");
  redirect(v3PostLoginPath());
}

export async function signupAction(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  if (!isSupabaseConfigured()) {
    return { error: "Supabase non configure.", message: null };
  }

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const fullName = String(formData.get("fullName") ?? "").trim();

  if (!email || !password) {
    return { error: "Email et mot de passe requis.", message: null };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { error: "Supabase indisponible.", message: null };
  }

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName } },
  });

  if (error) {
    return { error: mapAuthErrorMessage(error.message, error.code), message: null };
  }

  if (data.session) {
    await applyStayConnected(true);
    revalidatePath("/", "layout");
    redirect(v3PostLoginPath());
  }

  return {
    error: null,
    message: "Compte créé. Connectez-vous (ou confirmez l'email dans Supabase si demandé).",
  };
}

export async function logoutAction(): Promise<void> {
  const { purgeSupabaseAuthServer } = await import("@/lib/auth/purge-session.server");
  await purgeSupabaseAuthServer();
  revalidatePath("/", "layout");
  redirect("/auth/login");
}
