import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createSpoilerPolicy } from "./spoiler-policy";

test("oculta toda la jornada hasta que termina el último, incluso aplazados", () => {
  const fixtures = [
    { competition: "a", matchday: 1, status: "finished" },
    { competition: "a", matchday: 1, status: "scheduled" },
    { competition: "b", matchday: 1, status: "finished" },
    { competition: "a", matchday: 2, status: "finished" },
  ];
  const policy = createSpoilerPolicy(fixtures, true);
  assert.equal(policy.hideResult(fixtures[0]), true);
  assert.equal(policy.hideResult(fixtures[1]), true);
  assert.equal(policy.hideResult(fixtures[2]), false);
  assert.equal(policy.hideResult(fixtures[3]), false);
  assert.equal(policy.hideStandings(fixtures), true);
  assert.equal(policy.hideStandings(fixtures.slice(2)), false);
  assert.equal(createSpoilerPolicy(fixtures, false).hideResult(fixtures[0]), false);
  assert.equal(createSpoilerPolicy(fixtures.map((f) => ({ ...f, status: "finished" })), true).hideResult(fixtures[0]), false);
});

test("jornadas futuras no ocultan clasificación; directo sí", () => {
  const scheduled = [{ competition: "a", matchday: 1, status: "scheduled" }];
  assert.equal(createSpoilerPolicy(scheduled, true).hideStandings(scheduled), false);
  const live = [...scheduled, { ...scheduled[0], status: "live" }];
  assert.equal(createSpoilerPolicy(live, true).hideStandings(live), true);
});
