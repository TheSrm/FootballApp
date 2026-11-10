import assert from "node:assert/strict";
import test from "node:test";
import snapshot from "./data/laliga-2026.json";
import { loadCalendar, officialMatchday, validateCalendar } from "./laliga-matchdays";

test("el respaldo contiene jornadas completas, cruces únicos y todos los equipos", () => {
  for (const [code, count, size] of [["esp.1", 38, 10], ["esp.2", 42, 11]] as const) {
    const rounds = validateCalendar(snapshot.calendars[code], code);
    assert.equal(rounds.length, count);
    assert.equal(rounds.flatMap(r => r.matches).length, count * size);
  }
});

test("Atlético y Barcelona mantienen J12/J23 aunque se adelante el partido", () => {
  const rounds = validateCalendar(snapshot.calendars["esp.1"], "esp.1");
  assert.equal(officialMatchday(rounds, "1068", "83"), 12);
  assert.equal(officialMatchday(rounds, "83", "1068"), 23);
  assert.notEqual(officialMatchday(rounds, "86", "83"), 12);
});

test("identifica filiales y equipos de Hypermotion mediante IDs, no nombres", () => {
  const rounds = validateCalendar(snapshot.calendars["esp.2"], "esp.2");
  assert.equal(officialMatchday(rounds, "20983", "4438"), 1);
  assert.equal(officialMatchday(rounds, "3842", "131858"), 1);
  assert.throws(() => officialMatchday(rounds, "unknown", "4438"));
});

test("rechaza calendario parcial, jornadas duplicadas, IDs y equipos repetidos", () => {
  const original = snapshot.calendars["esp.1"];
  assert.throws(() => validateCalendar(original.slice(1), "esp.1"));
  const repeatedRound = structuredClone(original);
  repeatedRound[1].gameweek_week = 1;
  assert.throws(() => validateCalendar(repeatedRound, "esp.1"));
  const repeatedId = structuredClone(original);
  repeatedId[1].matches[0].match_id = repeatedId[0].matches[0].match_id;
  assert.throws(() => validateCalendar(repeatedId, "esp.1"));
  const repeatedTeam = structuredClone(original);
  repeatedTeam[0].matches[1].local_slug = repeatedTeam[0].matches[0].local_slug;
  assert.throws(() => validateCalendar(repeatedTeam, "esp.1"));
  assert.throws(() => validateCalendar(null, "esp.1"));
});

test("una caída, 403 o respuesta parcial de LaLiga conserva el respaldo oficial", async () => {
  const originalFetch = globalThis.fetch;
  try {
    for (const response of [
      () => Promise.reject(new Error("network down")),
      () => Promise.resolve(new Response("blocked", { status: 403 })),
      () => Promise.resolve(Response.json([])),
    ]) {
      globalThis.fetch = response as typeof fetch;
      const rounds = await loadCalendar("esp.1", 2026);
      assert.equal(officialMatchday(rounds, "1068", "83"), 12);
      assert.equal(rounds.length, 38);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("no aplica el calendario de 2026 a otra temporada", async () => {
  await assert.rejects(loadCalendar("esp.1", 2027), /no configurado/);
});
