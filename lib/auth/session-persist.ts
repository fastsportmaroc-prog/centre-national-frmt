import type { CookieOptions } from "@supabase/ssr";

export const V3_STAY_COOKIE = "v3_stay_connected";

export function isSupabaseAuthCookie(name: string): boolean {
  return name.startsWith("sb-") || name.includes("auth-token");
}

export function cookieOptionsForStay(
  options: CookieOptions | undefined,
  stayConnected: boolean
): CookieOptions {
  const next: CookieOptions = { ...(options ?? {}), path: options?.path ?? "/", sameSite: options?.sameSite ?? "lax" };
  if (!stayConnected) {
    delete next.maxAge;
    delete next.expires;
  }
  return next;
}
