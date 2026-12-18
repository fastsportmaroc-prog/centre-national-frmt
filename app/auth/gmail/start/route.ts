import { NextResponse, type NextRequest } from "next/server";
import { logEstProprietaire } from "@/v3/lib/logistique.server";
import { gmailConfigure, gmailEtat, gmailLienAutorisation } from "@/v3/lib/logistique-gmail.server";

export const dynamic = "force-dynamic";

/** Démarre l'autorisation Gmail en lecture seule, réservée à s.abderrazzaq. */
export async function GET(request: NextRequest) {
  const origine = request.nextUrl.origin;
  if (!(await logEstProprietaire())) {
    return NextResponse.redirect(new URL("/v3", origine));
  }
  if (!gmailConfigure()) {
    return NextResponse.redirect(new URL("/v3/logistique?gmail=config", origine));
  }
  const state = gmailEtat();
  const reponse = NextResponse.redirect(gmailLienAutorisation(origine, state));
  reponse.cookies.set("gmail_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: origine.startsWith("https"),
    path: "/",
    maxAge: 600,
  });
  return reponse;
}
