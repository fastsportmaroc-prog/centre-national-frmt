import { NextResponse, type NextRequest } from "next/server";
import { whoopCallback, whoopSync } from "@/v3/lib/whoop.server";
import { v3LogError } from "@/v3/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function page(titre: string, texte: string, ok: boolean) {
  const couleur = ok ? "#006233" : "#c1272d";
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${titre}</title></head><body style="margin:0;font-family:system-ui,-apple-system,sans-serif;background:#f4f7f4;display:flex;min-height:100vh;align-items:center;justify-content:center">
<div style="background:#fff;border-radius:18px;padding:28px 24px;max-width:420px;margin:16px;box-shadow:0 8px 24px rgba(0,0,0,.08);text-align:center">
<div style="font-size:44px">${ok ? "✅" : "⚠️"}</div>
<h1 style="color:${couleur};font-size:20px;margin:8px 0">${titre}</h1>
<p style="color:#334155;font-size:15px;line-height:1.5">${texte}</p>
<p style="color:#94a3b8;font-size:12px;margin-top:18px">Centre National de Tennis — FRMT</p></div></body></html>`;
  return new NextResponse(html, { status: ok ? 200 : 400, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

/** Retour OAuth WHOOP : le joueur a autorisé (ou refusé) l'accès à ses données. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const erreur = params.get("error");
  if (erreur) {
    return page("Connexion annulée", "L’accès WHOOP n’a pas été autorisé. Vous pouvez fermer cette page.", false);
  }
  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state) return page("Lien incomplet", "Paramètres de connexion manquants.", false);
  try {
    const { joueurId } = await whoopCallback(code, state);
    try {
      await whoopSync(joueurId, 365); // import de l'historique disponible
    } catch (e) {
      v3LogError("whoop import historique", e instanceof Error ? e.message : String(e));
    }
    return page(
      "WHOOP connecté",
      "Merci ! Votre bracelet WHOOP est maintenant relié au suivi de performance du Centre National. Vous pouvez fermer cette page.",
      true,
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    v3LogError("whoop callback", msg);
    return page("Connexion impossible", msg.replace(/[<>]/g, ""), false);
  }
}
