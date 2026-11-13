import { cookies } from "next/headers";
import { createSession, deleteSession, getSessionPlayer } from "./db";
import type { Player } from "./types";
import { localRedirect } from "./local-redirect";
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

export type Session = { id: string; token: string };

export async function getSession(): Promise<Session | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [id, token] = raw.split(".");
  if (!id || !token) return null;
  return { id, token };
}

/** Devuelve la ficha solo si la sesión existe y el token coincide. */
export async function getCurrentPlayer(): Promise<Player | null> {
  const session = await getSession();
  if (!session) return null;
  return getSessionPlayer(session.id, session.token);
}

export async function setSession(player: Player) {
  const session = await createSession(player.id);
  if (!session) return;
  const store = await cookies();
  store.set(COOKIE, `${session.id}.${session.token}`, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function clearSession() {
  const session = await getSession();
  if (session) await deleteSession(session.id);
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
  const safeNext = localRedirect(next);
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
  return { state, link: link === "1", next: localRedirect(next) };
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

/* --- Modo sin spoilers -------------------------------------------------- */

const NO_SPOILERS_COOKIE = "porra_nospoilers";

/** ¿Este navegador quiere ocultar los resultados hasta el final de la jornada? */
export async function readNoSpoilers(): Promise<boolean> {
  return (await cookies()).get(NO_SPOILERS_COOKIE)?.value === "1";
}

export async function toggleNoSpoilers(): Promise<boolean> {
  const store = await cookies();
  const next = store.get(NO_SPOILERS_COOKIE)?.value !== "1";
  if (next) {
    store.set(NO_SPOILERS_COOKIE, "1", {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: MAX_AGE,
    });
  } else {
    store.delete(NO_SPOILERS_COOKIE);
  }
  return next;
}
