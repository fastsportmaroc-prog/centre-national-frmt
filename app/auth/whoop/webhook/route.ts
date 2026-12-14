import { NextResponse, type NextRequest } from "next/server";
import { whoopJoueurParUserId, whoopSignatureValide, whoopSync } from "@/v3/lib/whoop.server";
import { v3LogError } from "@/v3/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Webhooks WHOOP v2 : recovery / sleep / workout mis à jour => resynchronise les 3 derniers jours du joueur. */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  const ok = whoopSignatureValide(
    raw,
    request.headers.get("x-whoop-signature"),
    request.headers.get("x-whoop-signature-timestamp"),
  );
  if (!ok) return NextResponse.json({ ok: false }, { status: 401 });

  let event: { user_id?: number | string; type?: string } = {};
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  if (event.user_id != null && event.type?.endsWith(".updated")) {
    const joueurId = await whoopJoueurParUserId(String(event.user_id));
    if (joueurId) {
      try {
        await whoopSync(joueurId, 3);
      } catch (e) {
        v3LogError("whoop webhook sync", e instanceof Error ? e.message : String(e));
      }
    }
  }
  return NextResponse.json({ ok: true });
}
