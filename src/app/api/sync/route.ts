import { NextResponse, type NextRequest } from "next/server";
import { syncFixtures } from "@/lib/sync";

export const dynamic = "force-dynamic";

/**
 * GET /api/sync
 * Protegido con CRON_SECRET (en local, si no defines el secreto, queda abierto).
 * En Vercel basta con añadir en vercel.json un cron apuntando a /api/sync.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const result = await syncFixtures();
  if (!result.ok) {
    return NextResponse.json(result, { status: 503 });
  }
  return NextResponse.json(result);
}
