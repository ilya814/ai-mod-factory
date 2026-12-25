import test from "node:test";
import assert from "node:assert/strict";
import { validateJavaProject } from "../src/engines/java.js";
import { validateBedrockProject } from "../src/engines/bedrock.js";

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
