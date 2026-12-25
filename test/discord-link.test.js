import test from "node:test";
import assert from "node:assert/strict";
import { store } from "../src/core/store.js";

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
