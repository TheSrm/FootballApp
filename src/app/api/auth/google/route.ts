import { NextResponse, type NextRequest } from "next/server";
import { rememberOAuthState } from "@/lib/auth";
import { getGoogleConfig, newState } from "@/lib/google";

export const dynamic = "force-dynamic";

/**
 * GET /api/auth/google            → entrar / crear cuenta
 * GET /api/auth/google?link=1     → vincular Google a la ficha actual
 */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const config = getGoogleConfig(origin);
  if (!config) {
    return NextResponse.redirect(new URL("/?auth=sin-configurar", origin));
  }

  const link = request.nextUrl.searchParams.get("link") === "1";
  const next = request.nextUrl.searchParams.get("next") ?? "";
  const state = newState();
  await rememberOAuthState(state, link, next);

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  url.searchParams.set("prompt", "select_account");
  url.searchParams.set("access_type", "online");

  return NextResponse.redirect(url);
}
