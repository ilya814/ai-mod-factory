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


test("Bedrock validator rejects duplicate UUIDs and unresolved pack dependencies", () => {
  const files = createBedrockStarterFiles({ name: "Validation Test", platform: "bedrock", minecraftVersion: "1.21.0" });
  const resource = JSON.parse(files.find(file => file.path === "resource_pack/manifest.json").content);
  resource.header.dependencies[0].uuid = "11111111-1111-4111-8111-111111111111";
  files.find(file => file.path === "resource_pack/manifest.json").content = JSON.stringify(resource);
  const behavior = JSON.parse(files.find(file => file.path === "behavior_pack/manifest.json").content);
  behavior.modules[0].uuid = behavior.header.uuid;
  files.find(file => file.path === "behavior_pack/manifest.json").content = JSON.stringify(behavior);
  const report = validateBedrockProject({ minecraftVersion: "1.21.0" }, files);
  assert.equal(report.valid, false);
  assert.ok(report.issues.some(issue => issue.code === "MANIFEST_UUID_DUPLICATE"));
  assert.ok(report.issues.some(issue => issue.code === "MANIFEST_DEPENDENCY_UNRESOLVED"));
});


test("Java generator emits loader-specific Gradle setup and entrypoint when exact versions are configured", () => {
  const cases = [
    { loader: "forge", settings: { loaderPluginVersion: "6.0.24", loaderVersion: "47.2.0" }, plugin: "net.minecraftforge.gradle", entry: "net.minecraftforge.fml.common.Mod" },
    { loader: "neoforge", settings: { loaderPluginVersion: "2.0.80", loaderVersion: "20.4.237" }, plugin: "net.neoforged.moddev", entry: "net.neoforged.fml.common.Mod" },
    { loader: "fabric", settings: { loaderPluginVersion: "1.8.14", loaderVersion: "0.16.10", mappingsVersion: "1.20.1+build.10" }, plugin: "fabric-loom", entry: "net.fabricmc.api.ModInitializer" }
  ];
  for (const item of cases) {
    const files = createJavaStarterFiles({ name: "Configured Mod", loader: item.loader, minecraftVersion: "1.20.1", settings: item.settings });
    const build = files.find(file => file.path === "build.gradle").content;
    const source = files.find(file => file.path.endsWith("ModEntrypoint.java")).content;
    assert.ok(build.includes(item.plugin), item.loader + " Gradle plugin missing");
    assert.ok(source.includes(item.entry), item.loader + " entrypoint missing");
  }
});

test("Java Fabric generator requires an exact mappings version", () => {
  assert.throws(() => createJavaStarterFiles({
    name: "Fabric Test", loader: "fabric", minecraftVersion: "1.20.1",
    settings: { loaderPluginVersion: "1.8.14", loaderVersion: "0.16.10" }
  }), /mappingsVersion/);
});
