import { NextResponse } from "next/server";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import {
  v3PushAbonnements,
  v3PushEnvoyer,
  v3PushLendemain,
  v3PushMaintenant,
  v3PushRecapJour,
  v3PushVapid,
} from "@/v3/lib/push.server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Envoie tout de suite, sur les téléphones de l'utilisateur connecté, le récap de demain. */
export async function POST() {
  const user = await getAuthUserFromServer();
  if (!user) return NextResponse.json({ ok: false, error: "Connexion requise." }, { status: 401 });
  try {
    const [vapid, subs] = await Promise.all([v3PushVapid(), v3PushAbonnements({ userId: user.id })]);
    if (!subs.length) return NextResponse.json({ ok: false, error: "Aucun téléphone abonné." });
    const payload = await v3PushRecapJour(v3PushLendemain(v3PushMaintenant().date), "Demain");
    const res = await Promise.all(subs.map((s) => v3PushEnvoyer(s, payload, vapid)));
    return NextResponse.json({ ok: res.some(Boolean), envoyes: res.filter(Boolean).length, total: subs.length });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
