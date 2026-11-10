import assert from "node:assert/strict";
import test from "node:test";
import {
  lineContainsTeam,
  lineMatchesFixture,
  normalizeTeamName,
  sameTeamName,
  teamIndexInLine,
} from "./team-names";

test("recognizes Atlético–Barcelona despite ESPN/RFEF name differences", () => {
  assert.equal(sameTeamName("Atlético Madrid", "Club Atlético de Madrid"), true);
  assert.equal(sameTeamName("Barcelona", "FC Barcelona"), true);
});

test("does not confuse FC Barcelona with Espanyol de Barcelona", () => {
  assert.equal(sameTeamName("Barcelona", "RCD Espanyol de Barcelona"), false);
  assert.equal(lineContainsTeam("RCD Espanyol de Barcelona Sevilla FC", "Barcelona"), false);
  assert.equal(lineContainsTeam("RCD Espanyol de Barcelona Sevilla FC", "Espanyol"), true);
  assert.equal(lineContainsTeam("Atlético de Madrid FC Barcelona", "Barcelona"), true);
  assert.equal(lineContainsTeam("Atlético de Madrid FC Barcelona", "Atlético Madrid"), true);
  assert.notEqual(
    normalizeTeamName("Barcelona"),
    normalizeTeamName("RCD Espanyol de Barcelona"),
  );
});

test("handles other common official-name differences", () => {
  assert.equal(sameTeamName("Racing Santander", "Real Racing Club de Santander"), true);
  assert.equal(sameTeamName("Real Sociedad", "Real Sociedad de Fútbol"), true);
  assert.equal(sameTeamName("Deportivo", "RC Deportivo"), true);
});

test("a flattened jornada cannot claim a team pairing that is not a match row", () => {
  const flattenedRound =
    "Club Atlético de Madrid FC Barcelona Sevilla FC Real Betis Balompié";
  const teams = ["Atlético Madrid", "Barcelona", "Sevilla", "Real Betis"];
  assert.equal(teams.filter((team) => lineContainsTeam(flattenedRound, team)).length, 4);
});

test("preserves home/away order to distinguish the return fixture", () => {
  const row = "Club Atlético de Madrid FC Barcelona";
  assert.ok(teamIndexInLine(row, "Atlético Madrid") < teamIndexInLine(row, "Barcelona"));
  const teams = ["Atlético Madrid", "Barcelona", "Espanyol", "Sevilla"];
  assert.equal(lineMatchesFixture(row, "Atlético Madrid", "Barcelona", teams), true);
  assert.equal(lineMatchesFixture(row, "Barcelona", "Atlético Madrid", teams), false);
});
