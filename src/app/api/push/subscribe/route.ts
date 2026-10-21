import { NextResponse, type NextRequest } from "next/server";
import { savePushSubscription, deletePushSubscription } from "@/lib/db";
import { getCurrentPlayer } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { endpoint, keys, action } = body;

  if (action === "unsubscribe") {
    if (endpoint) await deletePushSubscription(endpoint);
    return NextResponse.json({ ok: true });
  }

  if (!endpoint || !keys?.p256dh || !keys?.auth) {
    return NextResponse.json({ error: "Suscripción inválida" }, { status: 400 });
  }

  const player = await getCurrentPlayer();
  await savePushSubscription(endpoint, keys.p256dh, keys.auth, player?.id ?? null);
  return NextResponse.json({ ok: true });
}