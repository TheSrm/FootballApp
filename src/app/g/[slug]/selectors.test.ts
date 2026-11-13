import assert from "node:assert/strict";
import test from "node:test";
import type { FixtureView } from "@/lib/fixture-view";
import { buildMatchdayTabs, isInProgress, selectMatchdayFixtures } from "./selectors";

const now = Date.parse("2026-01-01T12:00:00Z");
function fixture(matchday: number, kickoff: string, status: FixtureView["status"] = "scheduled"): FixtureView {
  return { matchday, kickoff, status, stage: "league-phase", leg: null } as FixtureView;
}

test("selects requested or first future matchday, falling back to the last", () => {
  const views = [fixture(2, "2026-01-02T12:00:00Z"), fixture(1, "2025-12-31T12:00:00Z")];
  assert.equal(selectMatchdayFixtures(views, views, undefined, undefined, now).selected, 2);
  assert.equal(selectMatchdayFixtures(views, views, "1", undefined, now).selected, 1);
  assert.equal(selectMatchdayFixtures(views, views, "99", undefined, now + 200_000_000).selected, 2);
  assert.equal(selectMatchdayFixtures([], [], undefined, undefined, now).selected, undefined);
});

test("upcoming fixtures use the group, are sorted and paginated", () => {
  const views = Array.from({ length: 10 }, (_, i) => fixture(1, new Date(now + (10 - i) * 1000).toISOString()));
  const result = selectMatchdayFixtures([], [...views, fixture(1, new Date(now).toISOString())], "proximos", "99", now);
  assert.equal(result.upcomingFixtures.length, 10);
  assert.equal(result.upcomingPage, 2);
  assert.deepEqual(result.current, [views[1], views[0]]);
});

test("kickoff boundary and matchday labels", () => {
  const atKickoff = fixture(1, new Date(now).toISOString());
  assert.equal(isInProgress(atKickoff, now), true);
  assert.equal(isInProgress(atKickoff, now - 1), false);
  assert.equal(isInProgress(fixture(1, "2027-01-01", "live"), now), true);
  const knockout = { ...atKickoff, matchday: 2, stage: "round-of-16", leg: 2 } as FixtureView;
  const tabs = buildMatchdayTabs([knockout, atKickoff]);
  assert.deepEqual(tabs.matchdays, [1, 2]);
  assert.equal(tabs.tabLabels.get(2), "Octavos · Vuelta");
});
