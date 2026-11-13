// Carga pronósticos de partidos ya jugados (por ejemplo, una jornada que se
// apuntó en papel antes de que la app estuviera lista).
//
//   npm run predictions:load -- predictions.json
//   npm run predictions:load -- predictions.json --dry-run
//
// Con DATABASE_URL definida escribe en Postgres; si no, en data/db.json.
// No toca resultados ni puntos: los puntos se recalculan solos con el
// marcador real de ESPN.
import { promises as fs } from "node:fs";
import path from "node:path";
import { activeFixturesSql, activeJsonFixtures, groupCompetitions } from "./active-fixtures.mjs";

const { positional, flags, values } = parseArgs(process.argv.slice(2));
const file = positional[0];
// npm se queda con `--dry-run` (tiene el suyo) y lo deja en npm_config_dry_run.
const dryRun =
  flags.has("--dry-run") ||
  flags.has("--simular") ||
  process.env.npm_config_dry_run === "true" ||
  process.env.npm_config_dry_run === "1";
const overwrite = flags.has("--overwrite");
const allowUnfinished = flags.has("--allow-unfinished");
const groupArg = values.group;
const playerArg = values.player;

if (!file) {
  console.error(
    [
      "Uso: node scripts/load-predictions.mjs <fichero.json> [opciones]",
      "",
      "También: npm run predictions:load -- <fichero.json> (sin opciones)",
      "",
      "Opciones:",
      "  --simular           enseña lo que haría, sin escribir nada",
      "  --dry-run           igual que --simular (si se pasa directo a node)",
      "  --overwrite         reemplaza pronósticos que ya existían",
      "  --allow-unfinished   permite partidos aún no terminados",
      "  --group <slug>       fuerza la porra (si el JSON no la trae)",
      "  --player <nombre>    carga los pronósticos de un solo jugador",
    ].join("\n"),
  );
  process.exit(1);
}

function parseArgs(argv) {
  const flags = new Set();
  const values = {};
  const positional = [];
  const valueFlags = new Set(["--group", "--player"]);

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (valueFlags.has(arg)) {
      values[arg.slice(2)] = argv[index + 1];
      index += 1;
    } else if (arg.startsWith("--")) {
      flags.add(arg);
    } else {
      positional.push(arg);
    }
  }

  return { flags, values, positional };
}

function normalize(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function parseScore(value) {
  if (Array.isArray(value) && value.length === 2) {
    const [home, away] = value.map(Number);
    return validScore(home, away) ? [home, away] : null;
  }
  if (typeof value === "string") {
    const match = value.trim().match(/^(\d{1,2})\s*[-:]\s*(\d{1,2})$/);
    if (!match) return null;
    const home = Number(match[1]);
    const away = Number(match[2]);
    return validScore(home, away) ? [home, away] : null;
  }
  return null;
}

function isEmptyScore(value) {
  return value === null || value === undefined || String(value).trim() === "";
}

/** Fichas cuyo nombre contiene todas las palabras escritas («Inés» → la Inés). */
function matchingMembers(members, wanted) {
  const needle = normalize(wanted).split(" ").filter(Boolean);
  if (needle.length === 0) return [];
  return members.filter((member) => {
    const words = normalize(member.name).split(" ").filter(Boolean);
    return needle.every((token) => words.includes(token));
  });
}

function findMember(members, wanted) {
  const exact = members.filter(
    (member) => normalize(member.name) === normalize(wanted),
  );
  if (exact.length === 1) return exact[0];
  const candidates = matchingMembers(members, wanted);
  return candidates.length === 1 ? candidates[0] : null;
}

function validScore(home, away) {
  return (
    Number.isInteger(home) &&
    Number.isInteger(away) &&
    home >= 0 &&
    home <= 20 &&
    away >= 0 &&
    away <= 20
  );
}

function splitFixture(text) {
  const parts = String(text ?? "").split(/\s+(?:-|–|—|vs\.?|v)\s+/i);
  return parts.length === 2 ? parts.map((part) => part.trim()) : null;
}

function teamMatches(fixture, side, wanted) {
  const needle = normalize(wanted);
  if (needle.length < 2) return false;
  const names = side === "home"
    ? [fixture.home, fixture.homeAbbr]
    : [fixture.away, fixture.awayAbbr];
  return names.filter(Boolean).some((name) => {
    const haystack = normalize(name);
    return haystack.length >= 2 && haystack === needle;
  });
}

function resolveFixture(fixtures, wanted, home, away, matchday) {
  const pool = matchday ? fixtures.filter((f) => f.matchday === matchday) : fixtures;
  const direct = pool.filter(
    (fixture) =>
      teamMatches(fixture, "home", home) && teamMatches(fixture, "away", away),
  );
  if (direct.length === 1) return { fixture: direct[0] };
  if (direct.length > 1) {
    return { error: `${wanted}: hay varios partidos que encajan. Añade "matchday".\n${describe(direct)}` };
  }

  const reversed = pool.filter(
    (fixture) =>
      teamMatches(fixture, "home", away) && teamMatches(fixture, "away", home),
  );
  if (reversed.length === 1) {
    return {
      error: `${wanted}: el partido existe pero con los equipos al revés (${reversed[0].home} - ${reversed[0].away}). Escribe el local primero.`,
    };
  }

  return {
    error: `${wanted}: no encuentro ese partido. Revisa los nombres o añade "matchday".\n${describe(pool.slice(0, 8))}`,
  };
}

function resolveInputFixture(fixtures, allFixtures, entry, parts, matchday) {
  const metadata = ["fixtureId", "competition", "season"];
  const present = metadata.filter((key) => Object.hasOwn(entry, key));
  if (present.length > 0) {
    if (present.length !== metadata.length || typeof entry.fixtureId !== "string" ||
        !entry.fixtureId || typeof entry.competition !== "string" || !entry.competition ||
        !(entry.season === null || Number.isInteger(entry.season))) {
      return { error: `${entry.fixture}: identidad incompleta o inválida (fixtureId, competition y season son obligatorios juntos).` };
    }
    const fixture = fixtures.find((f) => f.id === entry.fixtureId);
    if (!fixture || fixture.competition !== entry.competition || (fixture.season ?? null) !== entry.season ||
        (matchday && fixture.matchday !== matchday) || !teamMatches(fixture, "home", parts[0]) ||
        !teamMatches(fixture, "away", parts[1])) {
      return { error: `${entry.fixture}: la identidad no coincide con un partido activo de esta porra.` };
    }
    return { fixture };
  }

  const found = resolveFixture(fixtures, entry.fixture, parts[0], parts[1], matchday);
  if (found.error) return found;
  const historical = allFixtures.filter((f) => (!matchday || f.matchday === matchday) &&
    teamMatches(f, "home", parts[0]) && teamMatches(f, "away", parts[1]));
  if (historical.length !== 1) {
    return { error: `${entry.fixture}: plantilla antigua ambigua entre partidos activos o históricos. Genera una plantilla nueva con identidad.` };
  }
  return found;
}

function describe(fixtures) {
  return fixtures
    .map(
      (fixture) =>
        `  · J${fixture.matchday} ${fixture.home} - ${fixture.away} ` +
        `(${formatDate(fixture.kickoff)}, ${fixture.id})`,
    )
    .join("\n");
}

function formatDate(iso) {
  return new Intl.DateTimeFormat("es-ES", {
    day: "2-digit",
    month: "short",
    year: "2-digit",
    timeZone: "Europe/Madrid",
  }).format(new Date(iso));
}

async function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const raw = await fs.readFile(path.join(process.cwd(), ".env.local"), "utf8");
    const match = raw.match(/^\s*DATABASE_URL\s*=\s*(.+)$/m);
    return match ? match[1].trim().replace(/^["']|["']$/g, "") : null;
  } catch {
    return null;
  }
}

async function readInput() {
  let raw;
  try {
    raw = (await fs.readFile(path.resolve(file), "utf8")).replace(/^\uFEFF/, "");
  } catch {
    throw new Error(`No encuentro el fichero ${file}.`);
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch (error) {
    throw new Error(`El JSON no es válido: ${error.message}`);
  }

  const group = groupArg ?? (Array.isArray(data) ? null : data.group);
  if (!group) {
    throw new Error('Falta la porra: añade "group" al JSON o pasa --group <slug>.');
  }

  // Modo "un jugador": `player` + `score` por partido. También vale --player.
  const player =
    playerArg ?? (Array.isArray(data) ? null : (data.player ?? data.membership));

  let matches = [];
  if (Array.isArray(data)) {
    matches = data;
  } else if (Array.isArray(data.matchdays)) {
    matches = data.matchdays.flatMap((entry) =>
      (entry.matches ?? []).map((match) => ({
        matchday: entry.matchday ?? match.matchday,
        ...match,
      })),
    );
  } else if (Array.isArray(data.matches)) {
    matches = data.matches;
  }

  if (matches.length === 0) {
    throw new Error('El JSON no tiene partidos: usa "matches" o "matchdays".');
  }

  if (player) {
    matches = matches.map((match) => {
      if (!match || typeof match !== "object") return match;
      if (match.scores || match.score === undefined) return match;
      return { ...match, scores: { [player]: match.score } };
    });
  }

  return { group, player, matches };
}

async function main() {
  const { group: groupKey, player, matches } = await readInput();
  const databaseUrl = await loadDatabaseUrl();

  console.log(dryRun ? "Vista previa (no se escribe nada)" : "Cargando pronósticos");
  console.log(`Destino: ${databaseUrl ? "Postgres" : "data/db.json"}`);
  if (player) console.log(`Jugador: ${player}`);
  console.log();

  const result = databaseUrl
    ? await loadPostgres(databaseUrl, groupKey, matches)
    : await loadJson(groupKey, matches);

  if (result.errors.length > 0) {
    console.error("\nHay errores; no se ha escrito nada:\n");
    for (const error of result.errors) console.error(`- ${error}\n`);
    process.exit(1);
  }

  for (const line of result.lines) console.log(line);
  console.log(
    `\nResumen: ${result.created} nuevos, ${result.updated} actualizados, ` +
      `${result.same} sin cambios, ${result.skipped} omitidos.`,
  );
  if (dryRun) console.log("Vista previa: vuelve a ejecutarlo sin --simular para guardar.");
}

function report(label, score, state) {
  const mark = {
    created: "nuevo",
    updated: "actualizado",
    same: "ya estaba",
    skipped: "omitido",
  }[state];
  const suffix = state === "skipped" ? " (usa --overwrite)" : "";
  return `  ${label}: ${score[0]}-${score[1]} · ${mark}${suffix}`;
}

async function loadPostgres(databaseUrl, groupKey, matches) {
  const { Client } = await import("pg");
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  const errors = [];
  const lines = [];
  const counters = { created: 0, updated: 0, same: 0, skipped: 0 };
  let inTransaction = false;

  try {
    await client.query("begin");
    inTransaction = true;
    // applyFixtures locks fixtures before changing fixtures or active seasons.
    await client.query("lock table fixtures in share row exclusive mode");
    const groupResult = await client.query(
      `select id, name, slug, competition, competitions from groups
       where slug = $1 or lower(name) = lower($1)`,
      [groupKey],
    );
    if (groupResult.rowCount === 0) throw new Error(`No existe la porra "${groupKey}".`);
    if (groupResult.rowCount > 1) {
      throw new Error(
        `Hay varias porras que se llaman "${groupKey}"; usa el slug del enlace.`,
      );
    }
    const group = groupResult.rows[0];
    console.log(`Porra: ${group.name} (${group.slug})\n`);

    const memberships = await client.query(
      "select id, name from memberships where group_id = $1",
      [group.id],
    );
    const members = memberships.rows;

    const fixturesResult = await client.query(
      `select f.id, f.matchday, f.home, f.away, f.home_abbr, f.away_abbr,
              f.kickoff::text as kickoff, f.status, f.competition, f.season,
              (${activeFixturesSql}) as active
       from fixtures f left join settings s on s.key = 'sync'
       where f.competition = any($1::text[]) order by f.kickoff asc`,
      [groupCompetitions(group)],
    );
    const allFixtures = fixturesResult.rows.map((row) => ({
      ...row,
      matchday: Number(row.matchday),
      kickoff: new Date(row.kickoff).toISOString(),
    }));
    const fixtures = allFixtures.filter((row) => row.active);

    const existing = new Map();
    if (memberships.rowCount > 0) {
      const predictions = await client.query(
        `select membership_id, fixture_id, home_goals, away_goals
         from predictions
         where membership_id = any($1::uuid[])`,
        [memberships.rows.map((row) => row.id)],
      );
      for (const row of predictions.rows) {
        existing.set(`${row.membership_id}|${row.fixture_id}`, {
          home: Number(row.home_goals),
          away: Number(row.away_goals),
        });
      }
    }

    const resolved = [];

    for (const entry of matches) {
      if (!entry || typeof entry !== "object" || !entry.fixture || !entry.scores) {
        errors.push('Cada partido necesita "fixture" y "scores".');
        continue;
      }

      const parts = splitFixture(entry.fixture);
      if (!parts) {
        errors.push(`${entry.fixture}: usa el formato "Local - Visitante".`);
        continue;
      }

      const matchday = entry.matchday ? Number(entry.matchday) : null;
      const found = resolveInputFixture(fixtures, allFixtures, entry, parts, matchday);
      if (found.error) {
        errors.push(found.error);
        continue;
      }

      const fixture = found.fixture;
      const scores = Object.entries(entry.scores).filter(
        ([, value]) => !isEmptyScore(value),
      );
      if (scores.length === 0) continue;

      if (fixture.status !== "finished" && !allowUnfinished) {
        errors.push(
          `${fixture.home} - ${fixture.away}: todavía no ha terminado (${fixture.status}). ` +
            "Solo se cargan partidos jugados; usa --allow-unfinished si es consciente.",
        );
        continue;
      }

      lines.push(
        `J${fixture.matchday} · ${fixture.home} - ${fixture.away} · ${formatDate(fixture.kickoff)}`,
      );

      for (const [playerName, rawScore] of scores) {
        const membership = findMember(members, playerName);
        if (!membership) {
          const candidates = matchingMembers(members, playerName);
          errors.push(
            candidates.length > 1
              ? `${fixture.home} - ${fixture.away}: "${playerName}" coincide con varias fichas ` +
                  `(${candidates.map((row) => row.name).join(", ")}). Escribe el nombre completo.`
              : `${fixture.home} - ${fixture.away}: no existe "${playerName}" en esta porra. ` +
                  `Jugadores: ${members.map((row) => row.name).join(", ") || "(ninguno)"}.`,
          );
          continue;
        }

        const score = parseScore(rawScore);
        if (!score) {
          errors.push(
            `${playerName} en ${fixture.home} - ${fixture.away}: marcador no válido ` +
              `(${JSON.stringify(rawScore)}). Usa "2-1".`,
          );
          continue;
        }

        const duplicate = resolved.some(
          (item) => item.membership.id === membership.id && item.fixture.id === fixture.id,
        );
        if (duplicate) {
          errors.push(
            `${playerName} en ${fixture.home} - ${fixture.away}: aparece dos veces en el fichero.`,
          );
          continue;
        }

        resolved.push({ fixture, membership, score });
      }
    }

    if (errors.length === 0) {
      try {
        for (const { fixture, membership, score } of resolved) {
          const key = `${membership.id}|${fixture.id}`;
          const before = existing.get(key);
          let state;

          if (before && before.home === score[0] && before.away === score[1]) {
            state = "same";
          } else if (before && !overwrite) {
            state = "skipped";
          } else if (before) {
            state = "updated";
          } else {
            state = "created";
          }

          if (!dryRun && state !== "same" && state !== "skipped") {
            const write = await client.query(
            `insert into predictions (membership_id, fixture_id, home_goals, away_goals)
             values ($1, $2, $3, $4)
             on conflict (membership_id, fixture_id) ${overwrite ? `do update set
               home_goals = excluded.home_goals,
               away_goals = excluded.away_goals,
               updated_at = now()` : "do nothing"}
             returning fixture_id`,
            [membership.id, fixture.id, score[0], score[1]],
          );
            if (write.rowCount === 0) state = "skipped";
          }
          lines.push(report(membership.name, score, state));
          counters[state] += 1;
        }

        if (dryRun) {
          await client.query("rollback");
        } else {
          await client.query("commit");
        }
        inTransaction = false;
      } catch (error) {
        await client.query("rollback");
        inTransaction = false;
        throw error;
      }
    }

    return { errors, lines, ...counters };
  } finally {
    if (inTransaction) await client.query("rollback");
    await client.end();
  }
}

async function loadJson(groupKey, matches) {
  const filePath =
    process.env.PORRA_DB_PATH ?? path.join(process.cwd(), "data", "db.json");

  let db;
  try {
    db = JSON.parse(
      (await fs.readFile(filePath, "utf8")).replace(/^\uFEFF/, ""),
    );
  } catch (error) {
    throw new Error(
      `No puedo leer ${filePath}: ${error.message}. La app lo crea al arrancar.`,
    );
  }

  const groups = db.groups ?? [];
  const group =
    groups.find((candidate) => candidate.slug === groupKey) ??
    groups.find((candidate) => normalize(candidate.name) === normalize(groupKey)) ??
    groups.find((candidate) => candidate.code === groupKey);

  if (!group) throw new Error(`No existe la porra "${groupKey}".`);

  const memberships = (db.memberships ?? db.players ?? []).filter(
    (member) => member.groupId === group.id,
  );
  const competitions = groupCompetitions(group);
  const allFixtures = (db.fixtures ?? []).map((fixture) => ({
    ...fixture,
    competition: fixture.competition ?? "uefa.champions",
    matchday: Number(fixture.matchday),
  })).filter((fixture) => competitions.includes(fixture.competition));
  const activeIds = new Set(activeJsonFixtures(db, group).map((fixture) => fixture.id));
  const fixtures = allFixtures.filter((fixture) => activeIds.has(fixture.id));

  const errors = [];
  const lines = [];
  const counters = { created: 0, updated: 0, same: 0, skipped: 0 };
  const now = new Date().toISOString();

  console.log(`Porra: ${group.name} (${group.slug})\n`);

  const resolved = [];

  for (const entry of matches) {
    if (!entry || typeof entry !== "object" || !entry.fixture || !entry.scores) {
      errors.push('Cada partido necesita "fixture" y "scores".');
      continue;
    }

    const parts = splitFixture(entry.fixture);
    if (!parts) {
      errors.push(`${entry.fixture}: usa el formato "Local - Visitante".`);
      continue;
    }

    const matchday = entry.matchday ? Number(entry.matchday) : null;
    const found = resolveInputFixture(fixtures, allFixtures, entry, parts, matchday);
    if (found.error) {
      errors.push(found.error);
      continue;
    }

    const fixture = found.fixture;
    const scores = Object.entries(entry.scores).filter(
      ([, value]) => !isEmptyScore(value),
    );
    if (scores.length === 0) continue;

    if (fixture.status !== "finished" && !allowUnfinished) {
      errors.push(
        `${fixture.home} - ${fixture.away}: todavía no ha terminado (${fixture.status}).`,
      );
      continue;
    }

    lines.push(
      `J${fixture.matchday} · ${fixture.home} - ${fixture.away} · ${formatDate(fixture.kickoff)}`,
    );

    for (const [playerName, rawScore] of scores) {
      const membership = findMember(memberships, playerName);
      if (!membership) {
        const candidates = matchingMembers(memberships, playerName);
        errors.push(
          candidates.length > 1
            ? `${fixture.home} - ${fixture.away}: "${playerName}" coincide con varias fichas ` +
                `(${candidates.map((member) => member.name).join(", ")}). Escribe el nombre completo.`
            : `${fixture.home} - ${fixture.away}: no existe "${playerName}" en esta porra. ` +
                `Jugadores: ${memberships.map((member) => member.name).join(", ") || "(ninguno)"}.`,
        );
        continue;
      }

      const score = parseScore(rawScore);
      if (!score) {
        errors.push(`${playerName}: marcador no válido (${JSON.stringify(rawScore)}).`);
        continue;
      }

      const duplicate = resolved.some(
        (item) => item.membership.id === membership.id && item.fixture.id === fixture.id,
      );
      if (duplicate) {
        errors.push(
          `${playerName} en ${fixture.home} - ${fixture.away}: aparece dos veces en el fichero.`,
        );
        continue;
      }

      resolved.push({ fixture, membership, score });
    }
  }

  if (errors.length === 0) {
    db.predictions ??= [];
    for (const { fixture, membership, score } of resolved) {
      const before = db.predictions.find(
        (prediction) =>
          prediction.fixtureId === fixture.id &&
          (prediction.playerId ?? prediction.membershipId) === membership.id,
      );

      let state;
      if (before && before.home === score[0] && before.away === score[1]) {
        state = "same";
      } else if (before && !overwrite) {
        state = "skipped";
      } else if (before) {
        state = "updated";
      } else {
        state = "created";
      }

      lines.push(report(membership.name, score, state));
      counters[state] += 1;

      if (dryRun || state === "same" || state === "skipped") continue;

      if (before) {
        before.home = score[0];
        before.away = score[1];
        before.updatedAt = now;
      } else {
        db.predictions.push({
          groupId: group.id,
          playerId: membership.id,
          fixtureId: fixture.id,
          home: score[0],
          away: score[1],
          updatedAt: now,
        });
      }
    }

    if (!dryRun && (counters.created > 0 || counters.updated > 0)) {
      await fs.writeFile(filePath, `${JSON.stringify(db, null, 2)}\n`, "utf8");
    }
  }

  return { errors, lines, ...counters };
}

main().catch((error) => {
  console.error(`\n${error.message}`);
  process.exit(1);
});
