import assert from "node:assert/strict";
import { test } from "node:test";
import { localRedirect } from "./local-redirect";

test("solo admite rutas locales como destino OAuth", () => {
  assert.equal(localRedirect("/g/grupo?j=2"), "/g/grupo?j=2");
  for (const path of ["https://example.org", "//example.org", "/\\example.org", "/\n/example.org", ""]) {
    assert.equal(localRedirect(path), "");
  }
});
