import test from "node:test";
import assert from "node:assert/strict";
import { store } from "../src/core/store.js";

test("project backups restore file contents and preserve a pre-restore snapshot", async () => {
  const project = await store.createProject({
    ownerId: "backup-owner", name: "Backup test", platform: "java",
    description: "", minecraftVersion: "1.21.1", loader: "fabric", settings: {}
  });
  await store.saveProjectFiles(project.id, [
    { path: "build.gradle", content: "original build" },
    { path: "src/Main.java", content: "original source" }
  ]);
  const backup = await store.createProjectBackup(project.id, "backup-owner", "Before edits");
  await store.saveProjectFiles(project.id, [
    { path: "build.gradle", content: "changed build" },
    { path: "extra.txt", content: "temporary file" }
  ]);

  const restored = await store.restoreProjectBackup(project.id, backup.id, "backup-owner");
  assert.equal(restored.restoredFiles, 2);
  const files = await store.listProjectFiles(project.id);
  assert.deepEqual(files.map(f => f.path).sort(), ["build.gradle", "src/Main.java"]);
  assert.equal(files.find(f => f.path === "build.gradle").content, "original build");
  assert.equal(files.find(f => f.path === "src/Main.java").content, "original source");
  assert.equal((await store.listProjectBackups(project.id, "backup-owner")).length, 2);
});
