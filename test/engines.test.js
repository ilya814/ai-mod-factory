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
