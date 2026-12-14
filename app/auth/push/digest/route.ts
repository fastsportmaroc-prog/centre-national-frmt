import { NextResponse, type NextRequest } from "next/server";
import {
  v3PushAbonnements,
  v3PushConfig,
  v3PushEnvoyer,
  v3PushLendemain,
  v3PushMaintenant,
  v3PushMarquerEnvoye,
  v3PushRecapJour,
  v3PushVapid,
} from "@/v3/lib/push.server";
import { v3LogError } from "@/v3/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Appelé chaque heure par pg_cron (Supabase). À l'heure configurée (20h Casablanca),
 * envoie une seule fois le programme du lendemain aux destinataires configurés.
 */
export async function POST(request: NextRequest) {
  try {
    const config = await v3PushConfig();
    const token = request.headers.get("x-cron-token");
    if (!token || token !== config.cron_token) return NextResponse.json({ ok: false }, { status: 401 });

    const now = v3PushMaintenant();
    const force = request.nextUrl.searchParams.get("force") === "1";
    const cible = v3PushLendemain(now.date);
    if (!force && (now.heure !== config.digest_heure || config.last_digest_for === cible)) {
      return NextResponse.json({ ok: true, skipped: true, heure: now.heure });
    }

    const [vapid, subs] = await Promise.all([
      v3PushVapid(),
      v3PushAbonnements({ emails: config.digest_emails ?? [] }),
    ]);
    const payload = await v3PushRecapJour(cible, "Demain");
    const res = await Promise.all(subs.map((s) => v3PushEnvoyer(s, payload, vapid)));
    await v3PushMarquerEnvoye(cible);
    return NextResponse.json({ ok: true, date: cible, envoyes: res.filter(Boolean).length, total: subs.length });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    v3LogError("push digest", msg);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
