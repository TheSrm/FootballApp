import { randomBytes } from "node:crypto";

/**
 * Identificador público del grupo: es la parte final del enlace.
 * 72 bits aleatorios, imposible de adivinar, así que el enlace es la invitación.
 */
export function makeSlug(): string {
  return randomBytes(9).toString("base64url");
}
