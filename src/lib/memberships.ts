import { findPlayersByGoogleSub, getGroupById } from "./db";
import type { Group, Player } from "./types";

/** Una ficha de jugador junto con la porra en la que juega. */
export type Membership = { player: Player; group: Group };

/** Todas las porras en las que juega una cuenta de Google. */
export async function listMemberships(sub: string): Promise<Membership[]> {
  const players = await findPlayersByGoogleSub(sub);
  if (players.length === 0) return [];

  const groups = await Promise.all(players.map((p) => getGroupById(p.groupId)));
  return players
    .map((player, index) => ({ player, group: groups[index] }))
    .filter((item): item is Membership => Boolean(item.group));
}

/** El identificador de grupo de una ruta tipo "/g/XXXX?j=1". */
export function slugFromPath(path: string): string | null {
  const match = /^\/g\/([^/?#]+)/.exec(path);
  return match ? match[1] : null;
}
