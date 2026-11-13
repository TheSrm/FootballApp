import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { activeJsonFixtures, groupCompetitions } from "./active-fixtures.mjs";

test("selecciona la temporada activa por competición y conserva el comportamiento legado", () => {
  const group = { competitions: ["a", "b", "uefa.champions"] };
  const fixtures = [
    { id: "a-active", competition: "a", season: 2026 },
    { id: "a-old", competition: "a", season: 2025 },
    { id: "a-null", competition: "a" },
    { id: "b-legacy", competition: "b", season: null },
    { id: "b-old", competition: "b", season: 2025 },
    { id: "legacy" },
    { id: "other", competition: "c" },
  ];
  assert.deepEqual(activeJsonFixtures({ fixtures, activeSeasons: { a: 2026 } }, group).map(f => f.id),
    ["a-active", "b-legacy", "legacy"]);
  assert.deepEqual(groupCompetitions({ competition: "b" }), ["b"]);
  assert.deepEqual(groupCompetitions({}), ["uefa.champions"]);
});

test("plantilla y carga JSON no mezclan temporadas ni competiciones", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "porra-scripts-"));
  try {
    const dbPath = path.join(dir, "db.json");
    const scriptDir = path.dirname(fileURLToPath(import.meta.url));
    const fixture = { matchday: 1, home: "Local", away: "Visitante", kickoff: "2026-09-01T12:00:00Z", status: "finished", homeScore: 1, awayScore: 0 };
    const db = {
      groups: [{ id: "g", slug: "grupo", name: "Grupo", competitions: ["a"] }],
      memberships: [{ id: "m", groupId: "g", name: "Jugador" }],
      activeSeasons: { a: 2026 },
      fixtures: [
        { ...fixture, id: "active", competition: "a", season: 2026 },
        { ...fixture, id: "old", competition: "a", season: 2025 },
        { ...fixture, id: "other", competition: "b", season: 2026 },
      ],
      predictions: [{ fixtureId: "old", playerId: "m", home: 9, away: 9 }],
    };
    await writeFile(dbPath, JSON.stringify(db));
    const env = { ...process.env, DATABASE_URL: "", PORRA_DB_PATH: dbPath };
    const run = (script, args) => spawnSync(process.execPath, [path.join(scriptDir, script), ...args], { cwd: dir, env, encoding: "utf8" });
    const template = path.join(dir, "template.json");
    const generated = run("generate-template.mjs", ["--matchday", "1", "--group", "grupo", "--output", template]);
    assert.equal(generated.status, 0, generated.stderr);
    const input = JSON.parse(await readFile(template, "utf8"));
    assert.equal(input.matchdays[0].matches.length, 1);
    assert.deepEqual({ ...input.matchdays[0].matches[0], score: undefined }, {
      fixtureId: "active", competition: "a", season: 2026,
      fixture: "Local - Visitante", score: undefined,
    });
    input.matchdays[0].matches[0].score = "2-1";
    await writeFile(template, JSON.stringify(input));
    const legacy = structuredClone(input);
    delete legacy.matchdays[0].matches[0].fixtureId;
    delete legacy.matchdays[0].matches[0].competition;
    delete legacy.matchdays[0].matches[0].season;
    const legacyPath = path.join(dir, "legacy.json");
    await writeFile(legacyPath, JSON.stringify(legacy));
    const ambiguous = run("load-predictions.mjs", [legacyPath]);
    assert.equal(ambiguous.status, 1);
    assert.match(ambiguous.stderr, /ambigua/);
    assert.deepEqual(JSON.parse(await readFile(dbPath, "utf8")).predictions, db.predictions);

    const transitioned = structuredClone(db);
    transitioned.activeSeasons.a = 2025;
    await writeFile(dbPath, JSON.stringify(transitioned));
    const stale = run("load-predictions.mjs", [template, "--overwrite"]);
    assert.equal(stale.status, 1);
    assert.match(stale.stderr, /identidad no coincide/);
    assert.deepEqual(JSON.parse(await readFile(dbPath, "utf8")).predictions, db.predictions);
    await writeFile(dbPath, JSON.stringify(db));
    const loaded = run("load-predictions.mjs", [template]);
    assert.equal(loaded.status, 0, loaded.stderr);
    const result = JSON.parse(await readFile(dbPath, "utf8"));
    assert.deepEqual(result.predictions.map(p => p.fixtureId), ["old", "active"]);
    assert.equal(result.predictions[0].home, 9);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
