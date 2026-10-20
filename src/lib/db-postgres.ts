import { randomUUID } from "node:crypto";
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import type {
  DataSource,
  Fixture,
  Group,
  MatchStatus,
  Player,
  Prediction,
  Stage,
} from "./types";
import type { GoogleIdentity } from "./google";
import { fallbackDb } from "./fallback";
import { makeSlug } from "./slugs";

/**
 * Backend de producción: Postgres. Se activa en cuanto existe DATABASE_URL
 * (Neon, Supabase, RDS...). El esquema se crea solo la primera vez.
 */
let pool: Pool | null = null;

function getPool(): Pool {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
    pool.on("error", (error) => {
      console.error("[db] error de conexión con Postgres:", error.message);
    });
  }
  return pool;
}

const SCHEMA = `
  do $$
  begin
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'groups' and column_name = 'code'
    ) and not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'groups' and column_name = 'slug'
    ) then
      alter table groups rename column code to slug;
    end if;
  end $$;

  create table if not exists groups (
    id uuid primary key,
    slug text not null unique,
    name text not null,
    created_at timestamptz not null default now()
  );

  create table if not exists players (
    id uuid primary key,
    group_id uuid not null references groups(id) on delete cascade,
    name text not null,
    token uuid not null,
    joined_at timestamptz not null default now(),
    google_sub text,
    email text,
    avatar text
  );
  create index if not exists players_group_idx on players(group_id);
  create index if not exists players_google_idx on players(google_sub);
  create unique index if not exists players_group_name_idx
    on players(group_id, lower(name));

  create table if not exists fixtures (
    id text primary key,
    matchday integer not null,
    stage text not null,
    home text not null,
    away text not null,
    home_abbr text,
    away_abbr text,
    home_logo text,
    away_logo text,
    kickoff timestamptz not null,
    status text not null,
    home_score integer,
    away_score integer
  );
  create index if not exists fixtures_kickoff_idx on fixtures(kickoff);

  create table if not exists predictions (
    id uuid primary key default gen_random_uuid(),
    player_id uuid not null references players(id) on delete cascade,
    fixture_id text not null references fixtures(id) on delete cascade,
    home integer not null check (home >= 0),
    away integer not null check (away >= 0),
    updated_at timestamptz not null default now(),
    unique (player_id, fixture_id)
  );

  create table if not exists meta (
    id text primary key,
    last_sync timestamptz,
    source text not null default 'fallback'
  );
`;

let schema: Promise<void> | null = null;

function ensureSchema(): Promise<void> {
  if (!schema) {
    schema = initSchema().catch((error) => {
      schema = null;
      throw error;
    });
  }
  return schema;
}

async function initSchema() {
  const client = await getPool().connect();
  try {
    await client.query(SCHEMA);
    // En el primer arranque (o si ESPN no responde) hay un calendario mínimo
    // para que la app nunca se quede en blanco.
    const { rows } = await client.query<{ n: number }>(
      "select count(*)::int as n from fixtures",
    );
    if (rows[0].n === 0) {
      await insertFixtures(client, fallbackDb().fixtures);
    }
  } finally {
    client.release();
  }
}

async function query<T extends QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<T[]> {
  await ensureSchema();
  const result = await getPool().query<T>(text, values);
  return result.rows;
}

/* --- Mapeo de filas ------------------------------------------------------ */

type GroupRow = {
  id: string;
  slug: string;
  name: string;
  created_at: Date;
};

type PlayerRow = {
  id: string;
  group_id: string;
  name: string;
  token: string;
  joined_at: Date;
  google_sub: string | null;
  email: string | null;
  avatar: string | null;
};

type FixtureRow = {
  id: string;
  matchday: number;
  stage: Stage;
  home: string;
  away: string;
  home_abbr: string | null;
  away_abbr: string | null;
  home_logo: string | null;
  away_logo: string | null;
  kickoff: Date;
  status: MatchStatus;
  home_score: number | null;
  away_score: number | null;
};

type PredictionRow = {
  id: string;
  group_id: string;
  player_id: string;
  fixture_id: string;
  home: number;
  away: number;
  updated_at: Date;
};

function toGroup(row: GroupRow): Group {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    createdAt: row.created_at.toISOString(),
  };
}

function toPlayer(row: PlayerRow): Player {
  return {
    id: row.id,
    groupId: row.group_id,
    name: row.name,
    token: row.token,
    joinedAt: row.joined_at.toISOString(),
    googleSub: row.google_sub,
    email: row.email,
    avatar: row.avatar,
  };
}

function toFixture(row: FixtureRow): Fixture {
  return {
    id: row.id,
    matchday: row.matchday,
    stage: row.stage,
    home: row.home,
    away: row.away,
    homeAbbr: row.home_abbr,
    awayAbbr: row.away_abbr,
    homeLogo: row.home_logo,
    awayLogo: row.away_logo,
    kickoff: row.kickoff.toISOString(),
    status: row.status,
    homeScore: row.home_score,
    awayScore: row.away_score,
  };
}

function toPrediction(row: PredictionRow): Prediction {
  return {
    id: row.id,
    groupId: row.group_id,
    playerId: row.player_id,
    fixtureId: row.fixture_id,
    home: row.home,
    away: row.away,
    updatedAt: row.updated_at.toISOString(),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === "23505"
  );
}

/* --- Consultas ----------------------------------------------------------- */

export async function getGroupBySlug(slug: string): Promise<Group | null> {
  const rows = await query<GroupRow>(
    "select id, slug, name, created_at from groups where slug = $1",
    [slug],
  );
  return rows[0] ? toGroup(rows[0]) : null;
}

export async function getGroupById(id: string): Promise<Group | null> {
  const rows = await query<GroupRow>(
    "select id, slug, name, created_at from groups where id = $1",
    [id],
  );
  return rows[0] ? toGroup(rows[0]) : null;
}

export async function getFixtures(): Promise<Fixture[]> {
  const rows = await query<FixtureRow>(
    "select * from fixtures order by kickoff asc",
  );
  return rows.map(toFixture);
}

export async function getSyncMeta(): Promise<{
  lastSync: string | null;
  source: DataSource;
  fixtures: number;
}> {
  const [meta] = await query<{ last_sync: Date | null; source: DataSource }>(
    "select last_sync, source from meta where id = 'main'",
  );
  const [count] = await query<{ n: number }>(
    "select count(*)::int as n from fixtures",
  );
  return {
    lastSync: meta?.last_sync ? meta.last_sync.toISOString() : null,
    source: meta?.source ?? "fallback",
    fixtures: count?.n ?? 0,
  };
}

export async function getPlayers(groupId: string): Promise<Player[]> {
  const rows = await query<PlayerRow>(
    "select * from players where group_id = $1 order by joined_at asc",
    [groupId],
  );
  return rows.map(toPlayer);
}

export async function getPredictions(groupId: string): Promise<Prediction[]> {
  const rows = await query<PredictionRow>(
    `select p.id, pl.group_id, p.player_id, p.fixture_id, p.home, p.away, p.updated_at
       from predictions p
       join players pl on pl.id = p.player_id
      where pl.group_id = $1`,
    [groupId],
  );
  return rows.map(toPrediction);
}

export async function getPlayer(id: string): Promise<Player | null> {
  const rows = await query<PlayerRow>("select * from players where id = $1", [id]);
  return rows[0] ? toPlayer(rows[0]) : null;
}

export async function createGroup(
  groupName: string,
  playerName: string,
  identity?: GoogleIdentity | null,
): Promise<{ group: Group; player: Player }> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = makeSlug();
    const taken = await query("select 1 from groups where slug = $1", [slug]);
    if (taken.length > 0) continue;

    const client = await getPool().connect();
    try {
      await client.query("begin");
      const groupRows = await client.query<GroupRow>(
        `insert into groups (id, slug, name) values ($1, $2, $3)
         returning id, slug, name, created_at`,
        [randomUUID(), slug, groupName],
      );
      const group = toGroup(groupRows.rows[0]);
      const playerRows = await client.query<PlayerRow>(
        `insert into players (id, group_id, name, token, google_sub, email, avatar)
         values ($1, $2, $3, $4, $5, $6, $7)
         returning *`,
        [
          randomUUID(),
          group.id,
          playerName,
          randomUUID(),
          identity?.sub ?? null,
          identity?.email ?? null,
          identity?.picture ?? null,
        ],
      );
      await client.query("commit");
      return { group, player: toPlayer(playerRows.rows[0]) };
    } catch (error) {
      await client.query("rollback");
      if (isUniqueViolation(error)) continue;
      throw error;
    } finally {
      client.release();
    }
  }
  throw new Error("No se pudo crear el grupo. Inténtalo otra vez.");
}

export async function joinGroup(
  slug: string,
  playerName: string,
  identity?: GoogleIdentity | null,
): Promise<{ group: Group; player: Player } | { error: string }> {
  const group = await getGroupBySlug(slug);
  if (!group) return { error: "No existe ningún grupo con ese enlace." };

  // Si ya jugaba aquí con esta cuenta de Google, recupera su ficha.
  if (identity) {
    const rows = await query<PlayerRow>(
      "select * from players where group_id = $1 and google_sub = $2 limit 1",
      [group.id, identity.sub],
    );
    if (rows[0]) return { group, player: toPlayer(rows[0]) };
  }

  // Si el nombre ya existe, devolvemos esa cuenta: así se recupera el historial
  // cuando se pierde la cookie (otro móvil, navegador limpio, etc.).
  const existing = await query<PlayerRow>(
    "select * from players where group_id = $1 and lower(name) = lower($2) limit 1",
    [group.id, playerName],
  );
  if (existing[0]) {
    if (identity && existing[0].google_sub && existing[0].google_sub !== identity.sub) {
      return { error: "Ese nombre está vinculado a otra cuenta de Google." };
    }
    if (identity && !existing[0].google_sub) {
      const updated = await query<PlayerRow>(
        `update players set google_sub = $2, email = $3, avatar = $4
          where id = $1 returning *`,
        [existing[0].id, identity.sub, identity.email, identity.picture],
      );
      return { group, player: toPlayer(updated[0]) };
    }
    return { group, player: toPlayer(existing[0]) };
  }

  try {
    const rows = await query<PlayerRow>(
      `insert into players (id, group_id, name, token, google_sub, email, avatar)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning *`,
      [
        randomUUID(),
        group.id,
        playerName,
        randomUUID(),
        identity?.sub ?? null,
        identity?.email ?? null,
        identity?.picture ?? null,
      ],
    );
    return { group, player: toPlayer(rows[0]) };
  } catch (error) {
    // Dos personas entrando a la vez con el mismo nombre.
    if (isUniqueViolation(error)) {
      const rows = await query<PlayerRow>(
        "select * from players where group_id = $1 and lower(name) = lower($2) limit 1",
        [group.id, playerName],
      );
      if (rows[0]) return { group, player: toPlayer(rows[0]) };
    }
    throw error;
  }
}

export async function findPlayersByGoogleSub(sub: string): Promise<Player[]> {
  const rows = await query<PlayerRow>(
    "select * from players where google_sub = $1 order by joined_at desc",
    [sub],
  );
  return rows.map(toPlayer);
}

export async function linkGoogle(
  playerId: string,
  identity: GoogleIdentity,
): Promise<Player | null> {
  const rows = await query<PlayerRow>(
    `update players set google_sub = $2, email = $3, avatar = $4
      where id = $1 returning *`,
    [playerId, identity.sub, identity.email, identity.picture],
  );
  return rows[0] ? toPlayer(rows[0]) : null;
}

/** Sustituye el calendario completo (sincronización con la API). */
export async function applyFixtures(
  fixtures: Fixture[],
  source: DataSource,
): Promise<void> {
  await ensureSchema();
  const client = await getPool().connect();
  try {
    await client.query("begin");
    await insertFixtures(client, fixtures);
    // Los partidos que ya no están en el calendario se van, y con ellos sus
    // pronósticos (on delete cascade).
    await client.query("delete from fixtures where not (id = any($1::text[]))", [
      fixtures.map((fixture) => fixture.id),
    ]);
    await client.query(
      `insert into meta (id, last_sync, source) values ('main', now(), $1)
       on conflict (id) do update set last_sync = excluded.last_sync, source = excluded.source`,
      [source],
    );
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

async function insertFixtures(client: PoolClient, fixtures: Fixture[]) {
  if (fixtures.length === 0) return;

  const values: unknown[] = [];
  const tuples = fixtures.map((fixture, index) => {
    const base = index * 13;
    const param = (offset: number) => `$${base + offset}`;
    values.push(
      fixture.id,
      fixture.matchday,
      fixture.stage,
      fixture.home,
      fixture.away,
      fixture.homeAbbr,
      fixture.awayAbbr,
      fixture.homeLogo,
      fixture.awayLogo,
      fixture.kickoff,
      fixture.status,
      fixture.homeScore,
      fixture.awayScore,
    );
    return `(${Array.from({ length: 13 }, (_, i) => param(i + 1)).join(", ")})`;
  });

  await client.query(
    `insert into fixtures (
       id, matchday, stage, home, away,
       home_abbr, away_abbr, home_logo, away_logo,
       kickoff, status, home_score, away_score
     ) values ${tuples.join(", ")}
     on conflict (id) do update set
       matchday = excluded.matchday,
       stage = excluded.stage,
       home = excluded.home,
       away = excluded.away,
       home_abbr = excluded.home_abbr,
       away_abbr = excluded.away_abbr,
       home_logo = excluded.home_logo,
       away_logo = excluded.away_logo,
       kickoff = excluded.kickoff,
       status = excluded.status,
       home_score = excluded.home_score,
       away_score = excluded.away_score`,
    values,
  );
}

export async function upsertPrediction(input: {
  groupId: string;
  playerId: string;
  fixtureId: string;
  home: number;
  away: number;
}): Promise<Prediction> {
  const rows = await query<{
    id: string;
    player_id: string;
    fixture_id: string;
    home: number;
    away: number;
    updated_at: Date;
  }>(
    `insert into predictions (player_id, fixture_id, home, away)
     values ($1, $2, $3, $4)
     on conflict (player_id, fixture_id) do update set
       home = excluded.home,
       away = excluded.away,
       updated_at = now()
     returning id, player_id, fixture_id, home, away, updated_at`,
    [input.playerId, input.fixtureId, input.home, input.away],
  );

  const row = rows[0];
  return {
    id: row.id,
    groupId: input.groupId,
    playerId: row.player_id,
    fixtureId: row.fixture_id,
    home: row.home,
    away: row.away,
    updatedAt: row.updated_at.toISOString(),
  };
}
