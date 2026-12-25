import test from "node:test";
import assert from "node:assert/strict";
import { store } from "../src/core/store.js";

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

test("Discord link codes are one-time and link to the same account identity", async () => {
  const userId = "test-user-discord-link";
  const discordId = "12345678901234567";
  const codeHash = "test-hash-" + Date.now();
  await store.createDiscordLinkCode(userId, codeHash, new Date(Date.now() + 60_000).toISOString());

  assert.equal(await store.consumeDiscordLinkCode(codeHash), userId);
  assert.equal(await store.consumeDiscordLinkCode(codeHash), null);

  await store.linkDiscordAccount(discordId, userId);
  const account = await store.getDiscordAccount(discordId);
  assert.equal(account.user_id, userId);
});

test("Discord bot authentication resolves the linked website account", async () => {
  const discordId = "12345678901234568";
  const userId = "verified-website-user";
  process.env.DISCORD_API_TOKEN = "private-test-token";
  await store.linkDiscordAccount(discordId, userId);
  const headers = { "x-factory-bot-token": "private-test-token", "x-discord-user-id": discordId };
  const req = { get: name => headers[name] || "" };
  const res = responseRecorder();
  let called = false;

  await requireAuth(req, res, () => { called = true; });
  assert.equal(called, true);
  assert.equal(req.user.id, userId);
  assert.equal(req.user.mode, "discord");
});
