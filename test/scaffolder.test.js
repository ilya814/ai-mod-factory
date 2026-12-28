import test from "node:test";
import assert from "node:assert/strict";
import { createBedrockStarterFiles, createJavaStarterFiles } from "../src/engines/scaffolder.js";
import { validateBedrockProject } from "../src/engines/bedrock.js";
import { validateJavaProject } from "../src/engines/java.js";

test("Java starter creates loader metadata and a documented Gradle scaffold", () => {
  const files = createJavaStarterFiles({ name: "Test Magic Mod", platform: "java", loader: "forge", minecraftVersion: "1.20.1" });
  const paths = new Set(files.map(file => file.path));
  assert.ok(paths.has("build.gradle"));
  assert.ok(paths.has("src/main/resources/META-INF/mods.toml"));
  assert.ok(paths.has("src/main/java/com/nexmod/test_magic_mod/ModEntrypoint.java"));
  assert.match(files.find(file => file.path === "README.md").content, /not yet a loader-ready playable mod/i);
  const report = validateJavaProject({ loader: "forge", minecraftVersion: "1.20.1", settings: {} }, files);
  assert.equal(report.valid, false);
  assert.ok(report.issues.some(issue => issue.code === "LOADER_GRADLE_PLUGIN_MISSING"));
  assert.equal(report.checks.find(check => check.name === "Loader Gradle plugin").status, "failed");
  assert.equal(report.checks.find(check => check.name === "Gradle compilation").status, "not_run");
});

test("Bedrock starter creates valid Behavior and Resource pack manifests", () => {
  const files = createBedrockStarterFiles({ name: "Crystal Tools", platform: "bedrock", minecraftVersion: "1.21.0" });
  const manifests = files.filter(file => file.path.endsWith("manifest.json")).map(file => JSON.parse(file.content));
  assert.equal(manifests.length, 2);
  assert.notEqual(manifests[0].header.uuid, manifests[1].header.uuid);
  assert.deepEqual(manifests[1].header.dependencies, [{ uuid: manifests[0].header.uuid, version: [1, 0, 0] }]);
  assert.ok(manifests.every(manifest => manifest.modules.length === 1));
  assert.ok(files.some(file => file.path === "behavior_pack/functions/tick.json"));
  assert.ok(files.some(file => file.path === "resource_pack/texts/en_US.lang"));
});
