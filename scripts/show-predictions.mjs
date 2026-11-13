// Muestra los pronósticos de un jugador para una jornada con resultados reales y puntos.
//
// Uso: node scripts/show-predictions.mjs --player "Regueiro" --matchday 3 --group PglNM93Nh_OU
//
// Requiere DATABASE_URL.

import { Pool } from "pg";
import { activeFixturesSql, groupCompetitions } from "./active-fixtures.mjs";

const argv = process.argv.slice(2);
const values = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith("--")) {
    values[argv[i].slice(2)] = argv[i + 1];
    i++;
  }
}

const player = values.player;
const matchday = Number(values.matchday);
const groupSlug = values.group;

if (!player || !matchday || !groupSlug) {
  console.error("Uso: node scripts/show-predictions.mjs --player \"Regueiro\" --matchday 3 --group PglNM93Nh_OU");
  process.exit(1);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();

try {
  const gRes = await client.query("select id, name, competition, competitions from groups where slug = $1", [groupSlug]);
  if (gRes.rows.length === 0) { console.error(`Grupo '${groupSlug}' no encontrado`); process.exit(1); }
  const group = gRes.rows[0];

  const normalize = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const playerTokens = normalize(player).split(/\s+/).filter(Boolean);

  const mRes = await client.query(
    `select m.id, m.name from memberships m where m.group_id = $1`,
    [group.id]
  );
  const exact = mRes.rows.filter(m => normalize(m.name) === normalize(player));
  let matches = exact.length === 1 ? exact : mRes.rows.filter(m => {
    const nameTokens = normalize(m.name).split(/\s+/).filter(Boolean);
    return playerTokens.every(t => nameTokens.includes(t));
  });

  if (matches.length === 0) { console.error(`Jugador '${player}' no encontrado`); process.exit(1); }
  if (matches.length > 1) { console.error(`Ambiguo: ${matches.map(m => m.name).join(", ")}`); process.exit(1); }
  const membership = matches[0];

  const fRes = await client.query(
    `select f.* from fixtures f left join settings s on s.key = 'sync'
     where ${activeFixturesSql} and f.matchday = $2 order by f.kickoff asc`,
    [groupCompetitions(group), matchday]
  );

  const pRes = await client.query(
    "select * from predictions where membership_id = $1",
    [membership.id]
  );
  const predMap = new Map(pRes.rows.map(p => [p.fixture_id, p]));

  function pointsFor(pred, fixture) {
    if (fixture.status !== "finished" || fixture.home_score === null || fixture.away_score === null) return null;
    const exact = pred.home_goals === fixture.home_score && pred.away_goals === fixture.away_score;
    if (exact) return 3;
    const realWinner = Math.sign(fixture.home_score - fixture.away_score);
    const predWinner = Math.sign(pred.home_goals - pred.away_goals);
    if (realWinner === predWinner) return 1;
    return 0;
  }

  console.log(`\n${group.name} · J${matchday} · ${membership.name}\n`);
  console.log("Partido".padEnd(40) + "Pronóstico".padEnd(14) + "Real".padEnd(10) + "Pts");
  console.log("-".repeat(70));

  let total = 0;
  let exactCount = 0, hits = 0;

  for (const f of fRes.rows) {
    const pred = predMap.get(f.id);
    const scoreStr = pred ? `${pred.home_goals}-${pred.away_goals}` : "—";
    const realStr = f.status === "finished" ? `${f.home_score}-${f.away_score}` : "pendiente";
    const pts = pred ? pointsFor(pred, f) : null;
    const ptsStr = pts === null ? "—" : String(pts);
    if (pts !== null) { total += pts; if (pts === 3) exactCount++; if (pts === 1) hits++; }

    const status = f.status === "finished" ? "" : " (no terminado)";
    console.log(
      `${f.home} - ${f.away}`.padEnd(40) +
      scoreStr.padEnd(14) +
      realStr.padEnd(10) +
      ptsStr + status
    );
  }

  console.log("-".repeat(70));
  console.log(`Total: ${total} pts · ${exactCount} exactos · ${hits} aciertos de ganador`);
  console.log();
} finally {
  client.release();
  await pool.end();
}
