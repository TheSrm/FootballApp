import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { mock, test } from "node:test";
import type { Db } from "./types";

test("una respuesta ESPN manifiestamente incompleta no modifica el calendario ni los pronósticos", async () => {
  const dbPath = path.join(process.env.LOCALAPPDATA ?? os.tmpdir(), `porra-sync-test-${randomUUID()}.json`);
  const previous = { ...process.env };
  const originalFetch = globalThis.fetch;
  process.env.PORRA_DB_PATH = dbPath;
  process.env.FOOTBALL_SEASON = "2026";
  delete process.env.DATABASE_URL;
  const db: Db = { accounts: [], memberships: [], sessions: [], groups: [], fixtures: [], predictions: [], lastSync: null, source: "fallback" };
  db.predictions.push({ groupId: "grupo", playerId: "jugador", fixtureId: "espn-guardado", home: 1, away: 0, updatedAt: "2026-01-01T00:00:00Z" });
  const initial = JSON.stringify(db);
  await fs.writeFile(dbPath, initial);
  try {
    const { ensureFresh, syncFixtures } = await import("./sync");
    // Se limitan las respuestas simuladas a Champions para evitar calendarios reales.
    const { COMPETITIONS } = await import("./competitions");
    const originalCompetitions = [...COMPETITIONS];
    const savedCompetitions = COMPETITIONS.splice(1);
    try {
    for (const [payload, expected] of [
      [{}, /Respuesta ESPN inválida/],
      [{ events: [{ id: "1" }] }, /Temporada ESPN incompleta/],
      [{ events: [
        { id: "válido", season: { year: 2026 }, date: "2026-09-01T00:00:00Z", competitions: [{ competitors: [
          { homeAway: "home", team: { displayName: "Local" } },
          { homeAway: "away", team: { displayName: "Visitante" } },
        ] }] },
        { id: "incompleto", season: { year: 2026 }, date: "2026-09-01T00:00:00Z", competitions: [] },
      ] }, /Partido ESPN incompleto para uefa\.champions/],
    ] as const) {
      globalThis.fetch = async () => new Response(JSON.stringify(payload), { status: 200 });
      const result = await syncFixtures();
      assert.equal(result.ok, false);
      if (!result.ok) assert.match(result.error, expected);
      assert.equal(await fs.readFile(dbPath, "utf8"), initial);
    }

      // Solo se usan partidos ficticios; no se consulta ningún proveedor.
      let calls = 0;
      let release!: () => void;
      let started!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const firstFetch = new Promise<void>((resolve) => { started = resolve; });
      globalThis.fetch = async () => {
        calls++;
        started();
        await gate;
        return new Response(JSON.stringify({ events: [{
          id: "ficticio", season: { year: 2026 }, date: "2026-09-01T00:00:00Z",
          competitions: [{ competitors: [
            { homeAway: "home", team: { displayName: "Local ficticio" } },
            { homeAway: "away", team: { displayName: "Visitante ficticio" } },
          ] }],
        }] }), { status: 200 });
      };
      const forced = syncFixtures();
      await firstFetch;
      const originalReadFile = fs.readFile;
      let reads = 0;
      let readsFinished!: () => void;
      const twoReads = new Promise<void>((resolve) => { readsFinished = resolve; });
      const readMock = mock.method(fs, "readFile", (async (...args: Parameters<typeof fs.readFile>) => {
        const result = await originalReadFile(...args);
        if (++reads === 2) readsFinished();
        return result;
      }) as typeof fs.readFile);
      const fresh = ensureFresh();
      const strict = ensureFresh(0);
      const secondForced = syncFixtures();
      await twoReads;
      await new Promise<void>((resolve) => setImmediate(resolve));
      readMock.mock.restore();
      release();
      const results = await Promise.all([forced, fresh, strict, secondForced]);
      assert.equal(calls, 2);
      assert.ok(results[0].ok);
      assert.equal(results[0].fixtures, 1, "el mismo ID en ambos años solo se guarda una vez");
      const stored = JSON.parse(await fs.readFile(dbPath, "utf8"));
      assert.equal(stored.fixtures.filter((fixture: { id: string }) => fixture.id === "espn-ficticio").length, 1);
      assert.deepEqual(results, Array(4).fill(results[0]));
      assert.equal((await ensureFresh()).ok, true);
      const skipped = await ensureFresh();
      assert.ok(skipped.ok && skipped.skipped);
      assert.equal(calls, 2);

      // El TTL válido sigue omitiendo la actualización incluso durante un forzado.
      let releaseFailure!: () => void;
      const failureGate = new Promise<void>((resolve) => { releaseFailure = resolve; });
      globalThis.fetch = async () => {
        calls++;
        await failureGate;
        throw new Error("fallo simulado");
      };
      const failing = syncFixtures();
      const joinedFailure = ensureFresh(0);
      const stillFresh = await ensureFresh();
      assert.ok(stillFresh.ok && stillFresh.skipped);
      await new Promise<void>((resolve) => setImmediate(resolve));
      releaseFailure();
      const failures = await Promise.all([failing, joinedFailure]);
      assert.deepEqual(failures[0], { ok: false, error: "fallo simulado" });
      assert.deepEqual(failures[1], failures[0]);
      assert.equal(calls, 4);
      await syncFixtures();
      assert.equal(calls, 6, "un fallo no debe impedir un nuevo intento");

      // Una lectura vieja no debe iniciar otra sincronización si esta ya terminó.
      let releaseRead!: () => void;
      let readStarted!: () => void;
      const readGate = new Promise<void>((resolve) => { releaseRead = resolve; });
      const readCaptured = new Promise<void>((resolve) => { readStarted = resolve; });
      const delayedRead = mock.method(fs, "readFile", (async (...args: Parameters<typeof fs.readFile>) => {
        const result = await originalReadFile(...args);
        readStarted();
        await readGate;
        return result;
      }) as typeof fs.readFile);
      const delayed = ensureFresh(0);
      await readCaptured;
      delayedRead.mock.restore();
      globalThis.fetch = async () => {
        calls++;
        return new Response(JSON.stringify({ events: [{
          id: "ficticio", season: { year: 2026 }, date: "2026-09-01T00:00:00Z",
          competitions: [{ competitors: [
            { homeAway: "home", team: { displayName: "Local ficticio" } },
            { homeAway: "away", team: { displayName: "Visitante ficticio" } },
          ] }],
        }, {
          id: "otro-ficticio", season: { year: 2026 }, date: "2026-09-02T00:00:00Z",
          competitions: [{ competitors: [
            { homeAway: "home", team: { displayName: "Local ficticio" } },
            { homeAway: "away", team: { displayName: "Visitante ficticio" } },
          ] }],
        }] }), { status: 200 });
      };
      const completed = await syncFixtures();
      releaseRead();
      assert.deepEqual(await delayed, completed);
      assert.equal(calls, 8);

      // Una respuesta válida pero parcial no debe borrar partidos ni pronósticos.
      const beforePartial = JSON.parse(await fs.readFile(dbPath, "utf8"));
      beforePartial.predictions.push({ groupId: "g", playerId: "p", fixtureId: "espn-ficticio", home: 1, away: 0, updatedAt: "2026-01-01T00:00:00Z" });
      await fs.writeFile(dbPath, JSON.stringify(beforePartial));
      const beforeBytes = await fs.readFile(dbPath, "utf8");
      globalThis.fetch = async () => new Response(JSON.stringify({ events: [{
        id: "otro-ficticio", season: { year: 2026 }, date: "2028-01-01T00:00:00Z",
        competitions: [{ competitors: [
          { homeAway: "home", team: { displayName: "Local" } },
          { homeAway: "away", team: { displayName: "Visitante" } },
        ] }],
      }] }), { status: 200 });
      const partial = await syncFixtures();
      assert.ok(!partial.ok && /falta espn-ficticio/.test(partial.error));
      assert.equal(await fs.readFile(dbPath, "utf8"), beforeBytes);

      // Una temporada nueva no debe borrar el histórico anterior.
      process.env.FOOTBALL_SEASON = "2027";
      globalThis.fetch = async () => new Response(JSON.stringify({ events: [{
        id: "nuevo", season: { year: 2027 }, date: "2027-09-01T00:00:00Z",
        competitions: [{ competitors: [
          { homeAway: "home", team: { displayName: "Local" } },
          { homeAway: "away", team: { displayName: "Visitante" } },
        ] }],
      }] }), { status: 200 });
      const transition = await syncFixtures();
      assert.ok(transition.ok);
      const afterTransition = JSON.parse(await fs.readFile(dbPath, "utf8"));
      assert.ok(afterTransition.fixtures.some((f: { id: string }) => f.id === "espn-ficticio"));
      assert.ok(afterTransition.predictions.some((p: { fixtureId: string }) => p.fixtureId === "espn-ficticio"));
      process.env.FOOTBALL_SEASON = "2026";

      // Un rechazo temprano no libera la ejecución mientras otra petición sigue activa.
      let releaseSlow!: () => void;
      let rejected!: () => void;
      const slowGate = new Promise<void>((resolve) => { releaseSlow = resolve; });
      const rejectionStarted = new Promise<void>((resolve) => { rejected = resolve; });
      globalThis.fetch = async () => {
        calls++;
        if (calls === 9) {
          rejected();
          throw new Error("rechazo temprano");
        }
        await slowGate;
        throw new Error("rechazo tardío");
      };
      const firstFailure = syncFixtures();
      await rejectionStarted;
      await new Promise<void>((resolve) => setImmediate(resolve));
      const sameFailure = syncFixtures();
      assert.equal(calls, 10);
      releaseSlow();
      assert.deepEqual(await sameFailure, await firstFailure);
      assert.equal(calls, 10);

      // También se esperan las peticiones de otras competiciones ante un fallo.
      COMPETITIONS.push(savedCompetitions[0]);
      let releaseOther!: () => void;
      let firstCompetitionFailed!: () => void;
      const otherGate = new Promise<void>((resolve) => { releaseOther = resolve; });
      const competitionFailure = new Promise<void>((resolve) => { firstCompetitionFailed = resolve; });
      globalThis.fetch = async (input) => {
        calls++;
        if (String(input).includes("uefa.champions")) {
          firstCompetitionFailed();
          throw new Error("competición fallida");
        }
        await otherGate;
        throw new Error("otra competición");
      };
      const competitionSync = syncFixtures();
      await competitionFailure;
      await new Promise<void>((resolve) => setImmediate(resolve));
      const joinedCompetitionSync = syncFixtures();
      assert.equal(calls, 14);
      releaseOther();
      assert.deepEqual(await joinedCompetitionSync, await competitionSync);
      assert.equal(calls, 14);
    } finally {
      COMPETITIONS.splice(0, COMPETITIONS.length, ...originalCompetitions);
    }
  } finally {
    mock.restoreAll();
    globalThis.fetch = originalFetch;
    for (const key of ["PORRA_DB_PATH", "FOOTBALL_SEASON", "DATABASE_URL"] as const) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
    await fs.unlink(dbPath);
  }
});
