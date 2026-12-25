import test from "node:test";
import assert from "node:assert/strict";

delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_PUBLISHABLE_KEY;
delete process.env.SUPABASE_ANON_KEY;
const { requireAuth } = await import("../src/server/auth.js");

function responseRecorder() {
  return {
    code: 200,
    body: null,
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

test("local development auth uses a fixed demo identity, not a client-supplied user id", async () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "test";
  const req = { get: () => "", headers: { "x-user-id": "attacker-controlled" } };
  const res = responseRecorder();
  let called = false;
  await requireAuth(req, res, () => { called = true; });
  assert.equal(called, true);
  assert.equal(req.user.id, "local-demo");
  if (previous === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = previous;
});

test("production mode rejects requests without a bearer token", async () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  const req = { get: () => "" };
  const res = responseRecorder();
  let called = false;
  await requireAuth(req, res, () => { called = true; });
  assert.equal(called, false);
  assert.equal(res.code, 401);
  assert.match(res.body.error, /Authentication required/);
  if (previous === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = previous;
});
