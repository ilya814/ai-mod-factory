import test from "node:test";
import assert from "node:assert/strict";
import { validateJavaProject } from "../src/engines/java.js";
import { validateBedrockProject } from "../src/engines/bedrock.js";
import { exportProject } from "../src/engines/exporter.js";
import JSZip from "jszip";

test("Java validation requires a supported loader", () => {
  const result = validateJavaProject({ loader: "unknown", minecraftVersion: "1.21.1", settings: {} });
  assert.equal(result.valid, false);
  assert.ok(result.issues.some(x => x.code === "JAVA_LOADER_REQUIRED"));
});
test("Bedrock validation does not require a main mod", () => {
  const result = validateBedrockProject({ loader: "bedrock", minecraftVersion: "1.21.50" });
  assert.equal(result.valid, true);
  assert.ok(!result.issues.some(x => x.code === "MAIN_MOD_UNCONFIGURED"));
});

test("Java validation checks loader metadata and Gradle project files", () => {
  const result = validateJavaProject({ loader: "fabric", minecraftVersion: "1.21.1", settings: { mainMod: { coordinates: "dev.example:core:1.0.0" } } }, [
    { path: "settings.gradle", content: "rootProject.name = 'Example'" },
    { path: "build.gradle", content: "plugins { id 'fabric-loom' }" },
    { path: "src/main/resources/fabric.mod.json", content: JSON.stringify({ id: "example" }) }
  ]);
  assert.equal(result.valid, true);
  assert.ok(result.checks.some(x => x.name === "Loader metadata" && x.status === "passed"));
});
test("Bedrock validation catches invalid manifest JSON and UUIDs", () => {
  const result = validateBedrockProject({ loader: "bedrock", minecraftVersion: "1.21.50" }, [
    { path: "manifest.json", content: JSON.stringify({ header: { uuid: "bad", version: [1,0,0] }, modules: [] }) },
    { path: "blocks/foo.json", content: "{" }
  ]);
  assert.equal(result.valid, false);
  assert.ok(result.issues.some(x => x.code === "MANIFEST_HEADER_UUID"));
  assert.ok(result.issues.some(x => x.code === "INVALID_JSON"));
});
test("Bedrock empty project remains a warning, not a main-mod requirement", () => {
  const result = validateBedrockProject({ loader: "bedrock", minecraftVersion: "1.21.50" });
  assert.equal(result.valid, true);
  assert.ok(!result.issues.some(x => x.code === "MAIN_MOD_UNCONFIGURED"));
});

test("Bedrock rejects JSON null roots without crashing", () => {
  const result = validateBedrockProject({ loader: "bedrock", minecraftVersion: "1.21.50" }, [
    { path: "manifest.json", content: "null" }
  ]);
  assert.equal(result.valid, false);
  assert.ok(result.issues.some(x => x.code === "JSON_ROOT_INVALID"));
});

test("Bedrock export creates an importable mcpack ZIP with nested assets", async () => {
  const manifest = {
    format_version: 2,
    header: { name: "Test Resource Pack", uuid: "a1b2c3d4-e5f6-4a7b-8c9d-0123456789ab", version: [1,0,0] },
    modules: [{ type: "resources", uuid: "b1b2c3d4-e5f6-4a7b-8c9d-0123456789ab", version: [1,0,0] }]
  };
  const result = await exportProject({ name: "Test", platform: "bedrock", minecraftVersion: "1.21.50" }, [
    { path: "manifest.json", content: JSON.stringify(manifest) },
    { path: "textures/blocks/stone.png", content: "test texture" }
  ], "pack");
  assert.equal(result.filename, "Test-Resource-Pack.mcpack");
  const zip = await JSZip.loadAsync(result.buffer);
  assert.ok(zip.file("manifest.json"));
  assert.ok(zip.file("textures/blocks/stone.png"));
});
test("Bedrock export bundles behavior and resource packs in an mcaddon", async () => {
  const makeManifest = (name, uuid, moduleUuid, type) => ({
    format_version: 2,
    header: { name, uuid, version: [1,0,0] },
    modules: [{ type, uuid: moduleUuid, version: [1,0,0] }]
  });
  const result = await exportProject({ name: "Example Addon", platform: "bedrock", minecraftVersion: "1.21.50" }, [
    { path: "behavior_pack/manifest.json", content: JSON.stringify(makeManifest("Behavior", "a1b2c3d4-e5f6-4a7b-8c9d-0123456789ab", "b1b2c3d4-e5f6-4a7b-8c9d-0123456789ab", "data")) },
    { path: "behavior_pack/loot_tables/test.json", content: "{}" },
    { path: "resource_pack/manifest.json", content: JSON.stringify(makeManifest("Resources", "c1b2c3d4-e5f6-4a7b-8c9d-0123456789ab", "d1b2c3d4-e5f6-4a7b-8c9d-0123456789ab", "resources")) },
    { path: "resource_pack/textures/blocks/stone.png", content: "texture" }
  ], "pack");
  assert.equal(result.filename, "Example-Addon.mcaddon");
  const addon = await JSZip.loadAsync(result.buffer);
  assert.ok(addon.file("Behavior.mcpack"));
  assert.ok(addon.file("Resources.mcpack"));
  const behavior = await JSZip.loadAsync(await addon.file("Behavior.mcpack").async("nodebuffer"));
  assert.ok(behavior.file("loot_tables/test.json"));
  assert.equal(behavior.file("resource_pack/textures/blocks/stone.png"), null);
});
