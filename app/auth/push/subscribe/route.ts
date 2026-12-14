import { NextResponse, type NextRequest } from "next/server";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { v3PushEnregistrer } from "@/v3/lib/push.server";

export const dynamic = "force-dynamic";

/** Enregistre l'abonnement push du téléphone de l'utilisateur connecté. */
export async function POST(request: NextRequest) {
  const user = await getAuthUserFromServer();
  if (!user) return NextResponse.json({ ok: false, error: "Connexion requise." }, { status: 401 });
  let sub: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } = {};
  try {
    sub = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Abonnement invalide." }, { status: 400 });
  }
  if (!sub.endpoint || !sub.keys?.p256dh || !sub.keys?.auth || !/^https:\/\//.test(sub.endpoint)) {
    return NextResponse.json({ ok: false, error: "Abonnement invalide." }, { status: 400 });
  }
  try {
    await v3PushEnregistrer({
      userId: user.id,
      email: user.email ?? null,
      endpoint: sub.endpoint,
      p256dh: sub.keys.p256dh,
      auth: sub.keys.auth,
      userAgent: request.headers.get("user-agent"),
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
