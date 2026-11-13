import assert from "node:assert/strict";
import test from "node:test";
import { selectOAuthMembership } from "./oauth-membership";

const first = { group: { slug: "primera" }, player: "a" };
const second = { group: { slug: "segunda" }, player: "b" };

test("selecciona la porra solicitada, incluso si hay varias", () => {
  assert.equal(selectOAuthMembership([first, second], "segunda"), second);
  assert.equal(selectOAuthMembership([first], "otra"), undefined);
  assert.equal(selectOAuthMembership([], "primera"), undefined);
});

test("sin destino solo entra automáticamente si hay una porra", () => {
  assert.equal(selectOAuthMembership([], null), null);
  assert.equal(selectOAuthMembership([first], null), first);
  assert.equal(selectOAuthMembership([first, second], null), null);
  assert.equal(selectOAuthMembership([first], ""), first);
});
