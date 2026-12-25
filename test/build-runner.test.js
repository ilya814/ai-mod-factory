import test from "node:test";
import assert from "node:assert/strict";
import { requestBuild } from "../src/engines/build-manager.js";
import { isBuildRunnerConfigured, executeRemoteBuild } from "../src/engines/runner-client.js";

test("runner remains disabled unless all three runner settings are present", async () => {
  const previous = {
    enabled: process.env.BUILD_RUNNER_ENABLED,
    url: process.env.BUILD_RUNNER_URL,
    token: process.env.BUILD_RUNNER_TOKEN
  };
  delete process.env.BUILD_RUNNER_ENABLED;
  delete process.env.BUILD_RUNNER_URL;
  delete process.env.BUILD_RUNNER_TOKEN;
  try {
    assert.equal(isBuildRunnerConfigured(), false);
    assert.deepEqual(await executeRemoteBuild({ project: {}, files: [], validation: {} }), { configured: false });
  } finally {
    for (const [key, value] of Object.entries({
      BUILD_RUNNER_ENABLED: previous.enabled,
      BUILD_RUNNER_URL: previous.url,
      BUILD_RUNNER_TOKEN: previous.token
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("valid Java project stays blocked when isolated runner is not configured", async () => {
  const previous = {
    enabled: process.env.BUILD_RUNNER_ENABLED,
    url: process.env.BUILD_RUNNER_URL,
    token: process.env.BUILD_RUNNER_TOKEN
  };
  delete process.env.BUILD_RUNNER_ENABLED;
  delete process.env.BUILD_RUNNER_URL;
  delete process.env.BUILD_RUNNER_TOKEN;
  try {
    const result = await requestBuild({
      id: "runner-test-project", name: "Runner test", platform: "java",
      loader: "fabric", minecraftVersion: "1.21.1",
      settings: { mainMod: { coordinates: "example:main:1.0.0" } }
    }, [
      { path: "settings.gradle", content: "rootProject.name = 'test'" },
      { path: "build.gradle", content: "plugins { id 'fabric-loom' }" },
      { path: "src/main/resources/fabric.mod.json", content: JSON.stringify({ id: "test" }) }
    ]);
    assert.equal(result.status, "blocked");
    assert.match(result.message, /isolated runner/i);
    assert.ok(result.build.logs.some(line => line.includes("No generated code was executed")));
  } finally {
    for (const [key, value] of Object.entries({
      BUILD_RUNNER_ENABLED: previous.enabled,
      BUILD_RUNNER_URL: previous.url,
      BUILD_RUNNER_TOKEN: previous.token
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
