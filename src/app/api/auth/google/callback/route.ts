import { NextResponse, type NextRequest } from "next/server";
import {
  clearOAuthState,
  clearPendingIdentity,
  getCurrentPlayer,
  readOAuthState,
  setPendingIdentity,
  setSession,
} from "@/lib/auth";
import { findPlayersByGoogleSub, getGroupById, linkGoogle } from "@/lib/db";
import { getGoogleConfig, sealIdentity, type GoogleIdentity } from "@/lib/google";

export const dynamic = "force-dynamic";

type TokenResponse = { access_token?: string; error?: string };
type UserInfo = {
  sub?: string;
  email?: string;
  name?: string;
  picture?: string;
};

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const params = request.nextUrl.searchParams;
  const config = getGoogleConfig(origin);

  const fail = (reason: string) =>
    NextResponse.redirect(new URL(`/?auth=${reason}`, origin));

  if (!config) return fail("sin-configurar");
  if (params.get("error")) return fail("cancelado");

  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state) return fail("incompleto");

  const stored = await readOAuthState();
  if (!stored || stored.state !== state) return fail("estado");
  await clearOAuthState();

  let identity: GoogleIdentity;
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
        grant_type: "authorization_code",
      }),
      cache: "no-store",
    });
    const tokens = (await tokenResponse.json()) as TokenResponse;
    if (!tokenResponse.ok || !tokens.access_token) throw new Error("token");

    const infoResponse = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      cache: "no-store",
    });
    const info = (await infoResponse.json()) as UserInfo;
    if (!infoResponse.ok || !info.sub || !info.email) throw new Error("userinfo");

    identity = {
      sub: info.sub,
      email: info.email,
      name: info.name?.trim() || info.email.split("@")[0],
      picture: info.picture ?? null,
    };
  } catch {
    return fail("google");
  }

  // Vincular con la ficha en la que ya está jugando.
  if (stored.link) {
    const player = await getCurrentPlayer();
    if (player) {
      await linkGoogle(player.id, identity);
      await clearPendingIdentity();
      const group = await getGroupById(player.groupId);
      return NextResponse.redirect(
        new URL(group ? `/g/${group.slug}?google=vinculado` : "/", origin),
      );
    }
  }

  // ¿Ya tiene ficha en algún grupo? Entra directo a la última.
  const memberships = await findPlayersByGoogleSub(identity.sub);
  if (memberships.length > 0) {
    await setSession(memberships[0]);
    await clearPendingIdentity();
    const group = await getGroupById(memberships[0].groupId);
    if (group) return NextResponse.redirect(new URL(`/g/${group.slug}`, origin));
  }

  // Cuenta nueva: volvemos a donde estaba con el nombre ya rellenado.
  const sealed = sealIdentity(identity);
  if (sealed) await setPendingIdentity(sealed);
  const target = stored.next || "/";
  const back = new URL(target, origin);
  back.searchParams.set("google", "1");
  return NextResponse.redirect(back);
}
