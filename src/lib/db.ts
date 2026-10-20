import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Db, DataSource, Fixture, Group, Player, Prediction } from "./types";
import type { GoogleIdentity } from "./google";
import { fallbackDb } from "./fallback";

/**
 * Persistencia en un JSON local. Suficiente para una porra entre amigos y
 * cero configuraciÃ³n. Todo el acceso pasa por estas funciones, asÃ­ que migrar
 * a Postgres/Supabase es cambiar solo este fichero.
 */
const DB_PATH =
  process.env.PORRA_DB_PATH ?? path.join(process.cwd(), "data", "db.json");

// Las escrituras se serializan para no pisarnos entre peticiones.
let queue: Promise<unknown> = Promise.resolve();

function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function write(db: Db) {
  await fs.mkdir(path.dirname(DB_PATH), { recursive: true });
  const tmp = `${DB_PATH}.${process.pid}.tmp`;
  await fs.writeFile(/* turbopackIgnore: true */ tmp, JSON.stringify(db, null, 2), "utf8");
  await fs.rename(/* turbopackIgnore: true */ tmp, DB_PATH);
}

async function read(): Promise<Db> {
  try {
    // `.replace` quita el BOM si alguien edita el JSON desde Windows.
    const raw = (await fs.readFile(/* turbopackIgnore: true */ DB_PATH, "utf8")).replace(
      /^\uFEFF/,
      "",
    );
    const db = JSON.parse(raw) as Db;
    // Compatibilidad con ficheros creados por versiones anteriores.
    db.lastSync ??= null;
    db.source ??= db.fixtures?.some((f) => f.id.startsWith("espn-")) ? "espn" : "fallback";
    return db;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      const db = fallbackDb();
      await write(db);
      return db;
    }
    throw error;
  }
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function makeCode(): string {
  let code = "";
  for (let i = 0; i < 5; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeCode(input: string): string {
  return input.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
}

export async function getGroupByCode(code: string): Promise<Group | null> {
  const db = await read();
  return db.groups.find((g) => g.code === normalizeCode(code)) ?? null;
}

export async function getGroupById(id: string): Promise<Group | null> {
  const db = await read();
  return db.groups.find((g) => g.id === id) ?? null;
}

export async function getFixtures(): Promise<Fixture[]> {
  const db = await read();
  return [...db.fixtures].sort(
    (a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff),
  );
}

export async function getSyncMeta(): Promise<{
  lastSync: string | null;
  source: DataSource;
  fixtures: number;
}> {
  const db = await read();
  return { lastSync: db.lastSync, source: db.source, fixtures: db.fixtures.length };
}

export async function getPlayers(groupId: string): Promise<Player[]> {
  const db = await read();
  return db.players
    .filter((p) => p.groupId === groupId)
    .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));
}

export async function getPredictions(groupId: string): Promise<Prediction[]> {
  const db = await read();
  return db.predictions.filter((p) => p.groupId === groupId);
}

export async function getPlayer(id: string): Promise<Player | null> {
  const db = await read();
  return db.players.find((p) => p.id === id) ?? null;
}

export async function createGroup(
  groupName: string,
  playerName: string,
  identity?: GoogleIdentity | null,
): Promise<{ group: Group; player: Player }> {
  return withLock(async () => {
    const db = await read();

    let code = makeCode();
    while (db.groups.some((g) => g.code === code)) code = makeCode();

    const group: Group = {
      id: randomUUID(),
      code,
      name: groupName,
      createdAt: new Date().toISOString(),
    };
    const player: Player = {
      id: randomUUID(),
      groupId: group.id,
      name: playerName,
      token: randomUUID(),
      joinedAt: new Date().toISOString(),
      ...identityFields(identity),
    };

    db.groups.push(group);
    db.players.push(player);
    await write(db);
    return { group, player };
  });
}

export async function joinGroup(
  code: string,
  playerName: string,
  identity?: GoogleIdentity | null,
): Promise<{ group: Group; player: Player } | { error: string }> {
  return withLock(async () => {
    const db = await read();
    const group = db.groups.find((g) => g.code === normalizeCode(code));
    if (!group) return { error: "No existe ningÃºn grupo con ese cÃ³digo." };

    // Si ya jugaba aquÃ­ con esta cuenta de Google, recupera su ficha.
    if (identity) {
      const byGoogle = db.players.find(
        (p) => p.groupId === group.id && p.googleSub === identity.sub,
      );
      if (byGoogle) return { group, player: byGoogle };
    }

    // Si el nombre ya existe, devolvemos esa cuenta: asÃ­ se recupera el historial
    // cuando se pierde la cookie (otro mÃ³vil, navegador limpio, etc.).
    const existing = db.players.find(
      (p) =>
        p.groupId === group.id &&
        p.name.toLowerCase() === playerName.toLowerCase(),
    );
    if (existing) {
      if (identity && existing.googleSub && existing.googleSub !== identity.sub) {
        return { error: "Ese nombre estÃ¡ vinculado a otra cuenta de Google." };
      }
      if (identity && !existing.googleSub) {
        Object.assign(existing, identityFields(identity));
        await write(db);
      }
      return { group, player: existing };
    }

    const player: Player = {
      id: randomUUID(),
      groupId: group.id,
      name: playerName,
      token: randomUUID(),
      joinedAt: new Date().toISOString(),
      ...identityFields(identity),
    };
    db.players.push(player);
    await write(db);
    return { group, player };
  });
}

function identityFields(identity?: GoogleIdentity | null) {
  if (!identity) return {};
  return { googleSub: identity.sub, email: identity.email, avatar: identity.picture };
}

export async function findPlayersByGoogleSub(sub: string): Promise<Player[]> {
  const db = await read();
  return db.players
    .filter((p) => p.googleSub === sub)
    .sort((a, b) => b.joinedAt.localeCompare(a.joinedAt));
}

export async function linkGoogle(
  playerId: string,
  identity: GoogleIdentity,
): Promise<Player | null> {
  return withLock(async () => {
    const db = await read();
    const player = db.players.find((p) => p.id === playerId);
    if (!player) return null;
    Object.assign(player, identityFields(identity));
    await write(db);
    return player;
  });
}

/** Sustituye el calendario completo (sincronizaciÃ³n con la API). */
export async function applyFixtures(
  fixtures: Fixture[],
  source: DataSource,
): Promise<void> {
  return withLock(async () => {
    const db = await read();
    const ids = new Set(fixtures.map((f) => f.id));
    db.fixtures = fixtures;
    // PronÃ³sticos de partidos que ya no existen (calendario viejo, aplazados...)
    db.predictions = db.predictions.filter((p) => ids.has(p.fixtureId));
    db.lastSync = new Date().toISOString();
    db.source = source;
    await write(db);
  });
}

export async function upsertPrediction(input: {
  groupId: string;
  playerId: string;
  fixtureId: string;
  home: number;
  away: number;
}): Promise<Prediction> {
  return withLock(async () => {
    const db = await read();
    const existing = db.predictions.find(
      (p) =>
        p.groupId === input.groupId &&
        p.playerId === input.playerId &&
        p.fixtureId === input.fixtureId,
    );

    if (existing) {
      existing.home = input.home;
      existing.away = input.away;
      existing.updatedAt = new Date().toISOString();
      await write(db);
      return existing;
    }

    const prediction: Prediction = {
      id: randomUUID(),
      groupId: input.groupId,
      playerId: input.playerId,
      fixtureId: input.fixtureId,
      home: input.home,
      away: input.away,
      updatedAt: new Date().toISOString(),
    };
    db.predictions.push(prediction);
    await write(db);
    return prediction;
  });
}
