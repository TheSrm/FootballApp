import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSummary, mergeStatistics } from "./espn-summary";
import type { Fixture } from "./types";

const fixture: Fixture = {
  id: "espn-123", competition: "esp.1", matchday: 1, stage: "league-phase", leg: null,
  home: "Casa", away: "Fuera", homeAbbr: null, awayAbbr: null, homeLogo: null,
  awayLogo: null, kickoff: "2026-01-01T00:00:00Z", status: "live", homeScore: 0,
  awayScore: 0, liveClock: null, livePhase: null,
};

test("omite partidos pendientes e identificadores ajenos a ESPN", async () => {
  assert.equal(await loadSummary({ ...fixture, status: "scheduled" }), null);
  assert.equal(await loadSummary({ ...fixture, id: "other" }), null);
});

test("procesa eventos anulados, estadísticas y alineaciones", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (input, init) => {
      assert.equal(String(input), "https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/summary?event=123");
      assert.equal(init?.next?.revalidate, 60);
      return Response.json({
        keyEvents: [{ scoringPlay: true, team: { displayName: "Casa" }, clock: { displayValue: "10'" }, participants: [{ athlete: { displayName: "Ángel" } }] }],
        commentary: [{ text: "Goal disallowed", time: { displayValue: "10'" }, play: { team: { displayName: "Casa" }, participants: [{ athlete: { displayName: "Angel" } }] } }],
        boxscore: { teams: [
          { homeAway: "home", statistics: [{ name: "saves", displayValue: "2" }] },
          { homeAway: "away", statistics: [{ name: "offsides", displayValue: "3" }] },
        ] },
          rosters: [{ team: { displayName: "Casa" }, formation: "4-4-2", roster: [{ starter: true, jersey: "1", formationPlace: "1", position: { abbreviation: "G" }, athlete: { displayName: "Jugador" } }] }],
      });
    };
    const summary = await loadSummary(fixture);
    assert.deepEqual(summary?.events?.map((event) => event.kind), ["goal-disallowed"]);
    assert.equal(summary?.statistics?.home.saves, 2);
    assert.equal(summary?.statistics?.away.offsides, 3);
    assert.deepEqual(summary?.lineups?.[0].starters, [{ name: "Jugador", number: "1", position: "G", formationPlace: 1 }]);
    assert.equal(mergeStatistics(null, summary!.statistics!).home.saves, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("devuelve null si ESPN falla", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => { throw new Error("network error"); };
    assert.equal(await loadSummary(fixture), null);
    globalThis.fetch = async () => new Response(null, { status: 503 });
    assert.equal(await loadSummary(fixture), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("conserva goles distintos y diferencia minutos de descuento", async () => {
  const originalFetch = globalThis.fetch;
  try {
    const goal = (id: string, minute: string, player: string) => ({ id, scoringPlay: true, team: { displayName: "Casa" }, clock: { displayValue: minute }, participants: [{ athlete: { displayName: player } }] });
    globalThis.fetch = async () => Response.json({
      keyEvents: [goal("1", "10'", "Ángel"), goal("2", "20'", "Ángel"), goal("3", "90+1'", "Otro"), goal("4", "90+2'", "Otro"), goal("5", "10'", "Tercero")],
      commentary: [
        { text: "Goal disallowed", play: { ...goal("1", "10'", "Angel") } },
        { text: "Goal disallowed", play: { ...goal("3", "90+1'", "Otro") } },
      ],
    });
    const events = (await loadSummary(fixture))?.events;
    assert.deepEqual(events?.filter((event) => event.kind === "goal").map((event) => [event.player, event.minute]), [["Ángel", "20'"], ["Otro", "90+2'"], ["Tercero", "10'"]]);
    assert.equal(events?.filter((event) => event.kind === "goal-disallowed").length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("no fusiona eventos distintos o incompletos, pero elimina duplicados entre fuentes", async () => {
  const originalFetch = globalThis.fetch;
  try {
    const team = { displayName: "Casa" };
    const player = [{ athlete: { displayName: "Jugador" } }];
    globalThis.fetch = async () => Response.json({
      keyEvents: [
        { id: "1", scoringPlay: true, team, clock: { displayValue: "10'" }, participants: player },
        { id: "2", scoringPlay: true, team, clock: { displayValue: "10'" }, participants: player },
        { scoringPlay: true, team }, { scoringPlay: true, team },
        { type: { text: "Goal disallowed" }, team, clock: { displayValue: "30'" }, participants: player },
      ],
      commentary: [{ text: "Goal disallowed", time: { displayValue: "30'" }, play: { team, participants: player } }],
    });
    const events = (await loadSummary(fixture))?.events;
    assert.equal(events?.filter((event) => event.kind === "goal").length, 4);
    assert.equal(events?.filter((event) => event.kind === "goal-disallowed").length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("permite el fallback cuando no hay eventos interpretables", async () => {
  const originalFetch = globalThis.fetch;
  try {
    for (const data of [{}, { keyEvents: [] }, { keyEvents: [{ type: { text: "Substitution" }, team: { displayName: "Casa" } }] }]) {
      globalThis.fetch = async () => Response.json(data);
      assert.equal((await loadSummary(fixture))?.events, null);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
