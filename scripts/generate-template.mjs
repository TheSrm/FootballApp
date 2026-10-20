// Genera una plantilla JSON con los partidos ya terminados de una jornada,
// lista para rellenar los pronósticos de un jugador.
//
// Uso:
//   node scripts/generate-template.mjs --matchday 3 --group PglNM93Nh_OU --player "Sergio Regueiro"
//   node scripts/generate-template.mjs --matchday 3 --group PglNM93Nh_OU --player "Sergio Regueiro" --output mi-plantilla.json
//
// Con DATABASE_URL definida lee de Postgres; si no, de data/db.json.

import { promises as fs } from "node:fs";
import path from "node:path";

// --- args ---
const argv = process.argv.slice(2);
const flags = {};
const values = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith("--")) {
    const key = argv[i].slice(2);
    if (["matchday", "group", "player", "output"].includes(key)) {
      values[key] = argv[i + 1];
      i++;
    } else {
      flags[key] = true;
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

// --- DB access ---
let fixtures, groups;
if (process.env.DATABASE_URL) {
  // Use pg directly
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  try {
    const gRes = await client.query("select id, slug from groups where slug = $1", [groupSlug]);
    if (gRes.rows.length === 0) { console.error(`Grupo '${groupSlug}' no encontrado`); process.exit(1); }
    const groupId = gRes.rows[0].id;
    const fRes = await client.query(
      "select * from fixtures where matchday = $1 order by kickoff asc",
      [matchday]
    );
    fixtures = fRes.rows.map(r => ({
      home: r.home, away: r.away, status: r.status,
      homeScore: r.home_score, awayScore: r.away_score,
      kickoff: r.kickoff, matchday: r.matchday,
    }));
    groups = gRes.rows;
  } finally {
    client.release();
    await pool.end();
  }
} else {
  const fs = await import("node:fs");
  const dbPath = process.env.PORRA_DB_PATH || path.join(process.cwd(), "data", "db.json");
  const raw = await fs.promises.readFile(dbPath, "utf8");
  const data = JSON.parse(raw);
  const group = data.groups?.find(g => g.slug === groupSlug);
  if (!group) { console.error(`Grupo '${groupSlug}' no encontrado`); process.exit(1); }
  fixtures = (data.fixtures || [])
    .filter(f => f.matchday === matchday)
    .sort((a, b) => a.kickoff.localeCompare(b.kickoff))
    .map(f => ({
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
        fixture: `${f.home} - ${f.away}`,
        score: "",
      })),
    },
  ],
};

await fs.promises.writeFile(outputFile, JSON.stringify(template, null, 2) + "\n");
console.log(`Plantilla generada: ${outputFile}`);
console.log(`  ${finished.length} partidos terminados de la J${matchday}:`);
for (const f of finished) {
  console.log(`  - ${f.home} ${f.homeScore}-${f.awayScore} ${f.away}`);
}
console.log(`\nRellena los "score" y carga con:`);
console.log(`  node scripts/load-predictions.mjs ${outputFile} --simular`);
console.log(`  node scripts/load-predictions.mjs ${outputFile}`);