import assert from "node:assert/strict";
import { test } from "node:test";
import { validateFixtures } from "./fixture-safety";
import type { Fixture } from "./types";

test("protege los desconocidos y la temporada sincronizada, pero permite una transición conocida", () => {
  const old = { id: "espn-1", competition: "uefa.champions" } as Fixture;
  const next = { ...old, id: "espn-2" };
  assert.throws(() => validateFixtures([old], [next], 2027), /falta espn-1/);
  assert.throws(() => validateFixtures([{ ...old, season: 2026 }], [next], 2026), /falta espn-1/);
  assert.doesNotThrow(() => validateFixtures([old], [old], 2026));
  assert.doesNotThrow(() => validateFixtures([{ ...old, season: 2026 }], [next], 2027));
  assert.throws(() => validateFixtures([{ ...old, season: 2026 }], [old], 2027), /incompatible/);
  assert.throws(() => validateFixtures([], [old, old], 2026), /duplicado/);
});
