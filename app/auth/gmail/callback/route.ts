import { NextResponse, type NextRequest } from "next/server";
import { logEstProprietaire } from "@/v3/lib/logistique.server";
import { gmailEnregistrerCode, releverBilletsZalagh } from "@/v3/lib/logistique-gmail.server";
import { v3LogError } from "@/v3/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function echapper(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
}

function page(titre: string, texte: string, ok: boolean) {
  const couleur = ok ? "#006233" : "#c1272d";
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${echapper(titre)}</title></head>
<body style="margin:0;font-family:system-ui,sans-serif;background:#f4f6f3;display:flex;min-height:100vh;align-items:center;justify-content:center">
<div style="background:#fff;border-radius:18px;padding:28px 24px;max-width:440px;margin:16px;text-align:center">
<h1 style="color:${couleur};font-size:20px;margin:0 0 8px">${echapper(titre)}</h1>
<p style="color:#334155;font-size:15px;line-height:1.5">${echapper(texte)}</p>
<p style="margin-top:18px"><a href="/v3/logistique" style="color:#006233;font-weight:700">Retour à la Logistique</a></p>
</div></body></html>`;
  return new NextResponse(html, { status: ok ? 200 : 400, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

/** Retour Google : enregistre le jeton puis relève les billets Zalagh Voyages. */
export async function GET(request: NextRequest) {
  if (!(await logEstProprietaire())) return page("Accès refusé", "Seul le compte s.abderrazzaq peut connecter cette boîte.", false);
  const params = request.nextUrl.searchParams;
  if (params.get("error")) return page("Connexion annulée", "L'accès à la boîte n'a pas été autorisé.", false);
  const code = params.get("code");
  const state = params.get("state");
  const attendu = request.cookies.get("gmail_oauth_state")?.value;
  if (!code || !state || !attendu || state !== attendu) return page("Lien invalide", "Recommencez la connexion depuis Logistique.", false);
  try {
    await gmailEnregistrerCode(request.nextUrl.origin, code);
    const releve = await releverBilletsZalagh();
    const reponse = page(
      "Boîte connectée",
      `Lecture seule de s.abderrazzaq@frmt.ma activée pour Zalagh Voyages. ${releve.crees} billet(s) proposé(s) à validation, ${releve.ignores} déjà connu(s).`,
      true,
    );
    reponse.cookies.set("gmail_oauth_state", "", { path: "/", maxAge: 0 });
    return reponse;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    v3LogError("gmail callback", msg);
    return page("Connexion impossible", msg, false);
  }
}
