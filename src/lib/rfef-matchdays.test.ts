import assert from "node:assert/strict";
import test from "node:test";
import type { Fixture } from "./types";
import { applyRfefMatchdays, parseRfefText } from "./rfef-matchdays";

function fixture(home: string, away: string, matchday = 13): Fixture {
  return {
    id: "espn-test",
    competition: "esp.1",
    matchday,
    stage: "league-phase",
    leg: null,
    home,
    away,
    homeAbbr: null,
    awayAbbr: null,
    homeLogo: null,
    awayLogo: null,
    kickoff: "2026-11-08T20:00:00Z",
    status: "finished",
    homeScore: 1,
    awayScore: 1,
    liveClock: null,
    livePhase: null,
  };
}

test("puts the official Atlético de Madrid–Barcelona fixture in Jornada 12", () => {
  const source = `
Jornada 12 (08/11/2026)
Club Atlético de Madrid FC Barcelona
Sevilla FC Deportivo Alavés
Jornada 13 (22/11/2026)
FC Barcelona Villarreal CF
Getafe CF Club Atlético de Madrid
`;
  const fixtures = [
    fixture("Atlético Madrid", "Barcelona"),
    fixture("Barcelona", "Villarreal"),
  ];

  assert.equal(applyRfefMatchdays(fixtures, parseRfefText(source)), true);
  assert.deepEqual(fixtures.map((item) => item.matchday), [12, 13]);
});

test("rejects partial official calendars instead of leaving stale jornadas", () => {
  const fixtures = [fixture("Atlético Madrid", "Barcelona"), fixture("Sevilla", "Valencia")];
  const matches = parseRfefText(`Jornada 12 (08/11/2026)\nClub Atlético de Madrid FC Barcelona`);

  assert.equal(applyRfefMatchdays(fixtures, matches), false);
  assert.deepEqual(fixtures.map((item) => item.matchday), [0, 0]);
});
