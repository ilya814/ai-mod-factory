import test from "node:test";
import assert from "node:assert/strict";
import { store } from "../src/core/store.js";

test("projects and build history are scoped to the owning account", async () => {
  const a = await store.createProject({ ownerId: "owner-a", name: "Owner A project", platform: "java", description: "", minecraftVersion: "1.21.1", loader: "fabric", settings: {} });
  const b = await store.createProject({ ownerId: "owner-b", name: "Owner B project", platform: "bedrock", description: "", minecraftVersion: "latest", loader: "bedrock", settings: {} });

  assert.deepEqual((await store.listProjects("owner-a")).map(p => p.id), [a.id]);
  assert.equal(await store.getProject(a.id, "owner-b"), null);
  assert.equal((await store.listProjects("owner-b"))[0].id, b.id);

  await store.createBuild(a.id, "java", { status: "blocked" });
  await store.createBuild(b.id, "bedrock", { status: "blocked" });
  assert.deepEqual((await store.listBuilds("owner-a")).map(build => build.project_id), [a.id]);
  assert.deepEqual((await store.listBuilds("owner-b")).map(build => build.project_id), [b.id]);

  await store.deleteProject(a.id, "owner-b");
  assert.ok(await store.getProject(a.id, "owner-a"));
});
