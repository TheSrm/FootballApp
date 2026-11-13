import assert from "node:assert/strict";
import test from "node:test";
import { buildEvolution, buildStandings, pointsFor } from "./scoring";
import type { Fixture, Player, Prediction } from "./types";

function fixture(id: string, matchday: number, overrides: Partial<Fixture> = {}): Fixture {
  return {
    id, matchday, competition: "test", stage: "league-phase", leg: null,
    home: "Local", away: "Visitante", homeAbbr: null, awayAbbr: null,
    homeLogo: null, awayLogo: null, kickoff: "", status: "finished",
    homeScore: 2, awayScore: 1, liveClock: null, livePhase: null,
    ...overrides,
  };
}

function player(id: string, name: string): Player {
  return { id, name, accountId: id, groupId: "g", joinedAt: "", googleSub: null, email: null, avatar: null };
}

function prediction(playerId: string, fixtureId: string, home: number, away: number): Prediction {
  return { playerId, fixtureId, home, away, groupId: "g", updatedAt: "" };
}

test("puntuación: exacto, signo, empate, fallo y partidos sin resultado definitivo", () => {
  const f = fixture("f", 1);
  assert.equal(pointsFor({ home: 2, away: 1 }, f), 3);
  assert.equal(pointsFor({ home: 1, away: 0 }, f), 1);
  assert.equal(pointsFor({ home: 0, away: 1 }, f), 0);
  assert.equal(pointsFor({ home: 0, away: 0 }, fixture("e", 1, { homeScore: 1, awayScore: 1 })), 1);
  assert.equal(pointsFor({ home: 0, away: 1 }, fixture("v", 1, { homeScore: 1, awayScore: 2 })), 1);
  for (const overrides of [
    { status: "scheduled" as const }, { status: "live" as const },
    { homeScore: null }, { awayScore: null },
  ]) assert.equal(pointsFor({ home: 2, away: 1 }, fixture("f", 1, overrides)), null);
});

test("clasificación cuenta pronósticos existentes, incluyendo pendientes, y desempata", () => {
  const players = [player("b", "Bea"), player("a", "Ana"), player("c", "Celia")];
  const fixtures = [fixture("one", 1), fixture("two", 2), fixture("live", 2, { status: "live" })];
  const predictions = [
    prediction("a", "one", 2, 1), prediction("a", "live", 2, 1), prediction("a", "missing", 2, 1),
    prediction("b", "one", 1, 0), prediction("b", "two", 1, 0),
    prediction("c", "one", 1, 0), prediction("c", "two", 1, 0),
  ];
  assert.deepEqual(buildStandings(players, predictions, fixtures), [
    { playerId: "a", name: "Ana", points: 3, exact: 1, hits: 1, played: 2 },
    { playerId: "b", name: "Bea", points: 2, exact: 0, hits: 2, played: 2 },
    { playerId: "c", name: "Celia", points: 2, exact: 0, hits: 2, played: 2 },
  ]);
});

test("evolución acumula jornadas ordenadas, incluye jornadas en directo y conserva el slot", () => {
  const players = [player("b", "Bea"), player("a", "Ana"), player("c", "Celia")];
  const fixtures = [fixture("three", 3, { status: "live" }), fixture("two", 2), fixture("one", 1), fixture("four", 4, { status: "scheduled" })];
  const predictions = [prediction("a", "one", 2, 1), prediction("a", "two", 1, 0), prediction("b", "two", 2, 1), prediction("b", "three", 2, 1), prediction("c", "missing", 2, 1)];
  assert.deepEqual(buildEvolution(players, predictions, fixtures), {
    matchdays: [1, 2, 3], max: 4,
    lines: [
      { playerId: "a", name: "Ana", slot: 1, total: 4, values: [3, 4, 4] },
      { playerId: "b", name: "Bea", slot: 0, total: 3, values: [0, 3, 3] },
      { playerId: "c", name: "Celia", slot: 2, total: 0, values: [0, 0, 0] },
    ],
  });
  assert.deepEqual(buildEvolution(players, predictions, [fixture("future", 1, { status: "scheduled" })]), { matchdays: [], lines: [], max: 0 });
});
