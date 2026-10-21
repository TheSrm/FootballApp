import { NextResponse, type NextRequest } from "next/server";
import webpush from "web-push";
import { getPushSubscriptions, getFixtures } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT ?? "mailto:admin@laporra.app";

  if (!publicKey || !privateKey) {
    return NextResponse.json({ error: "VAPID keys no configuradas" }, { status: 500 });
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);

  // Check if there are matches today or tomorrow
  const fixtures = await getFixtures();
  const now = Date.now();
  const tomorrow = now + 24 * 60 * 60 * 1000;
  const upcoming = fixtures.filter((f) => {
    const t = Date.parse(f.kickoff);
    return t > now && t < tomorrow && f.status === "scheduled";
  });

  if (upcoming.length === 0) {
    return NextResponse.json({ ok: true, sent: 0, reason: "No hay partidos próximos" });
  }

  const subs = await getPushSubscriptions();
  let sent = 0;
  let failed = 0;

  const payload = JSON.stringify({
    title: "⚽ La Porra · Champions",
    body: `Hoy hay ${upcoming.length} partido${upcoming.length > 1 ? "s" : ""} de Champions. ¡Haz tus pronósticos antes del pitido!`,
  });

  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
      );
      sent++;
    } catch (err) {
      failed++;
      // Remove invalid subscriptions (410 Gone)
      if ((err as any)?.statusCode === 410) {
        await (await import("@/lib/db")).deletePushSubscription(sub.endpoint);
      }
    }
  }

  return NextResponse.json({ ok: true, sent, failed, upcoming: upcoming.length });
}