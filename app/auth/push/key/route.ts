import { NextResponse } from "next/server";
import { v3PushVapid } from "@/v3/lib/push.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { publicKey } = await v3PushVapid();
    return NextResponse.json({ publicKey });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
