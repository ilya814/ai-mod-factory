import test from "node:test";
import assert from "node:assert/strict";
import { store } from "../src/core/store.js";

test("private assets are downloadable and deletable only by their owner", async () => {
  const content = Buffer.from("asset-bytes");
  const asset = await store.uploadAsset({
    ownerId: "asset-owner-a", projectId: null, name: "sample.png",
    kind: "texture", contentType: "image/png", buffer: content
  });

  assert.equal((await store.listAssets("asset-owner-a")).some(x => x.id === asset.id), true);
  assert.equal(await store.downloadAsset(asset.id, "asset-owner-b"), null);
  const downloaded = await store.downloadAsset(asset.id, "asset-owner-a");
  assert.equal(downloaded.contentType, "image/png");
  assert.deepEqual(downloaded.buffer, content);
  assert.equal(await store.deleteAsset(asset.id, "asset-owner-b"), false);
  assert.equal(await store.deleteAsset(asset.id, "asset-owner-a"), true);
  assert.equal(await store.downloadAsset(asset.id, "asset-owner-a"), null);
});
