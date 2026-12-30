import assert from "node:assert/strict";
import { test } from "node:test";
import { clientAddress, createRateLimiter } from "./rate-limit";

test("limits each client per window and says how long to wait", () => {
  const check = createRateLimiter(2, 60_000);
  assert.equal(check("a", 0), 0);
  assert.equal(check("a", 1_000), 0);
  assert.equal(check("a", 15_500), 45);
  assert.equal(check("b", 15_500), 0, "clients are counted separately");
  assert.equal(check("a", 60_000), 0, "a new window starts");
});

test("forgets the oldest clients instead of growing without bound", () => {
  const check = createRateLimiter(1, 60_000, 2);
  assert.equal(check("a", 0), 0);
  assert.equal(check("b", 1), 0);
  assert.equal(check("c", 2), 0);
  assert.ok(check("b", 3) > 0, "recent clients stay limited");
  assert.equal(check("a", 4), 0, "the oldest client was evicted");
});

test("reads the client address from proxy headers", () => {
  assert.equal(clientAddress(new Headers({ "x-real-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2" })), "1.1.1.1");
  assert.equal(clientAddress(new Headers({ "x-forwarded-for": "2.2.2.2, 3.3.3.3" })), "2.2.2.2");
  assert.equal(clientAddress(new Headers()), "unknown");
});
