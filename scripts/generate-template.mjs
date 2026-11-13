// Genera una plantilla JSON con los partidos ya terminados de una jornada,
// lista para rellenar los pronósticos de un jugador.
//
// Uso:
//   node scripts/generate-template.mjs --matchday 3 --group PglNM93Nh_OU --player "Sergio Regueiro"
//   node scripts/generate-template.mjs --matchday 3 --group PglNM93Nh_OU --player "Sergio Regueiro" --output mi-plantilla.json
//
// Con DATABASE_URL definida lee de Postgres; si no, de data/db.json.

import fs from "node:fs/promises";
import path from "node:path";
import { activeFixturesSql, activeJsonFixtures, groupCompetitions } from "./active-fixtures.mjs";

const argv = process.argv.slice(2);
const values = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith("--")) {
    const key = argv[i].slice(2);
    if (["matchday", "group", "player", "output"].includes(key)) {
      values[key] = argv[i + 1];
      i++;
    }
  }
}

const matchday = Number(values.matchday);
const groupSlug = values.group;
const player = values.player || "Jugador";
const outputFile = values.output || `predicciones-j${matchday}-${player.replace(/\s+/g, "-").toLowerCase()}.json`;

if (!matchday || !groupSlug) {
  console.error("Uso: node scripts/generate-template.mjs --matchday 3 --group PglNM93Nh_OU --player \"Sergio Regueiro\"");
  process.exit(1);
}

let fixtures;
if (process.env.DATABASE_URL) {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  try {
    const gRes = await client.query("select id, slug, competition, competitions from groups where slug = $1", [groupSlug]);
    if (gRes.rows.length === 0) { console.error(`Grupo '${groupSlug}' no encontrado`); process.exit(1); }
    const fRes = await client.query(
      `select f.* from fixtures f left join settings s on s.key = 'sync'
       where ${activeFixturesSql} and f.matchday = $2 order by f.kickoff asc`,
      [groupCompetitions(gRes.rows[0]), matchday]
    );
    fixtures = fRes.rows.map(r => ({
      id: r.id, competition: r.competition, season: r.season ?? null,
      home: r.home, away: r.away, status: r.status,
      homeScore: r.home_score, awayScore: r.away_score,
      kickoff: r.kickoff, matchday: r.matchday,
    }));
  } finally {
    client.release();
    await pool.end();
  }
} else {
  const dbPath = process.env.PORRA_DB_PATH || path.join(process.cwd(), "data", "db.json");
  const raw = await fs.readFile(dbPath, "utf8");
  const data = JSON.parse(raw);
  const group = data.groups?.find(g => g.slug === groupSlug);
  if (!group) { console.error(`Grupo '${groupSlug}' no encontrado`); process.exit(1); }
  fixtures = activeJsonFixtures(data, group)
    .filter(f => f.matchday === matchday)
    .sort((a, b) => a.kickoff.localeCompare(b.kickoff))
    .map(f => ({
      id: f.id, competition: f.competition ?? "uefa.champions", season: f.season ?? null,
      home: f.home, away: f.away, status: f.status,
      homeScore: f.homeScore, awayScore: f.awayScore,
      kickoff: f.kickoff, matchday: f.matchday,
    }));
}

const finished = fixtures.filter(f => f.status === "finished");

if (finished.length === 0) {
  console.log(`No hay partidos terminados en la J${matchday}.`);
  process.exit(0);
}

const template = {
  group: groupSlug,
  player: player,
  matchdays: [
    {
      matchday: matchday,
      matches: finished.map(f => ({
        fixtureId: f.id,
        competition: f.competition,
        season: f.season,
        fixture: `${f.home} - ${f.away}`,
        score: "",
      })),
    },
  ],
};

await fs.writeFile(outputFile, JSON.stringify(template, null, 2) + "\n");
console.log(`Plantilla generada: ${outputFile}`);
console.log(`  ${finished.length} partidos terminados de la J${matchday}:`);
for (const f of finished) {
  console.log(`  - ${f.home} ${f.homeScore}-${f.awayScore} ${f.away}`);
}
console.log(`\nRellena los "score" y carga con:`);
console.log(`  node scripts/load-predictions.mjs ${outputFile} --simular`);
console.log(`  node scripts/load-predictions.mjs ${outputFile}`);
