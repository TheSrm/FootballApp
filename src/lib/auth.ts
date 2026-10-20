import { cookies } from "next/headers";
import { getPlayer } from "./db";
import type { Player } from "./types";
import {
  openIdentity,
  sealIdentity,
  OAUTH_COOKIE,
  PENDING_COOKIE,
  type GoogleIdentity,
} from "./google";

const COOKIE = "porra_session";
const MAX_AGE = 60 * 60 * 24 * 365;
// Cuenta de Google recordada: sirve para listar tus porras sin sesión activa.
const IDENTITY_COOKIE = "porra_google";
const IDENTITY_MAX_AGE = 60 * 60 * 24 * 180;
const secure = process.env.NODE_ENV === "production";

export type Session = { playerId: string; token: string };

export async function getSession(): Promise<Session | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [playerId, token] = raw.split(".");
  if (!playerId || !token) return null;
  return { playerId, token };
}

/** Devuelve el jugador solo si el token de la cookie coincide con el guardado. */
export async function getCurrentPlayer(): Promise<Player | null> {
  const session = await getSession();
  if (!session) return null;
  const player = await getPlayer(session.playerId);
  if (!player || player.token !== session.token) return null;
  return player;
}

export async function setSession(player: Player) {
  const store = await cookies();
  store.set(COOKIE, `${player.id}.${player.token}`, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function clearSession() {
  const store = await cookies();
  store.delete(COOKIE);
}

/* --- Flujo OAuth de Google ---------------------------------------------- */

export async function rememberOAuthState(
  state: string,
  link: boolean,
  next: string,
) {
  const store = await cookies();
  const safeNext = next.startsWith("/") ? next : "";
  const payload = safeNext
    ? Buffer.from(safeNext, "utf8").toString("base64url")
    : "";
  store.set(OAUTH_COOKIE, `${state}.${link ? "1" : "0"}.${payload}`, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 600,
  });
}

export async function readOAuthState() {
  const raw = (await cookies()).get(OAUTH_COOKIE)?.value;
  if (!raw) return null;
  const [state, link, payload] = raw.split(".");
  if (!state) return null;
  let next = "";
  if (payload) {
    try {
      next = Buffer.from(payload, "base64url").toString("utf8");
    } catch {
      next = "";
    }
  }
  return { state, link: link === "1", next: next.startsWith("/") ? next : "" };
}

export async function clearOAuthState() {
  (await cookies()).delete(OAUTH_COOKIE);
}

/** Identidad de Google a la espera de que el usuario elija grupo. */
export async function readPendingIdentity(): Promise<GoogleIdentity | null> {
  const raw = (await cookies()).get(PENDING_COOKIE)?.value;
  return openIdentity(raw);
}

export async function setPendingIdentity(sealed: string) {
  const store = await cookies();
  store.set(PENDING_COOKIE, sealed, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 900,
  });
}

export async function clearPendingIdentity() {
  (await cookies()).delete(PENDING_COOKIE);
}

/* --- Cuenta de Google recordada ----------------------------------------- */

export async function rememberIdentity(identity: GoogleIdentity) {
  const sealed = sealIdentity(identity);
  if (!sealed) return;
  (await cookies()).set(IDENTITY_COOKIE, sealed, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: IDENTITY_MAX_AGE,
  });
}

/** Cuenta de Google de este navegador, aunque no haya sesión en una porra. */
export async function readIdentity(): Promise<GoogleIdentity | null> {
  const raw = (await cookies()).get(IDENTITY_COOKIE)?.value;
  return openIdentity(raw);
}

export async function forgetIdentity() {
  (await cookies()).delete(IDENTITY_COOKIE);
}
