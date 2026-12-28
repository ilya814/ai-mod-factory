import test from "node:test";
import assert from "node:assert/strict";
import { executeRemoteBuild } from "../src/engines/runner-client.js";

async function withRunnerEnv(fn) {
  const keys = ["BUILD_RUNNER_ENABLED", "BUILD_RUNNER_URL", "BUILD_RUNNER_TOKEN", "NODE_ENV"];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  process.env.BUILD_RUNNER_ENABLED = "true";
  process.env.BUILD_RUNNER_URL = "https://runner.example.test";
  process.env.BUILD_RUNNER_TOKEN = "test-token";
  process.env.NODE_ENV = "production";
  try { await fn(); }
  finally {
    globalThis.fetch = originalFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
}

test("remote runner accepts only a valid protocol response and preserves test states", async () => {
  await withRunnerEnv(async () => {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, "https://runner.example.test/v1/builds");
      assert.equal(options.headers.authorization, "Bearer test-token");
      return {
        ok: true,
        text: async () => JSON.stringify({
          protocolVersion: 1, status: "succeeded", jobId: "job-123",
          artifactPath: "artifacts/build.jar",
          logs: ["Gradle build completed."],
          tests: [{ name: "Gradle compile", status: "passed" }, { name: "Minecraft gameplay", status: "not_run", reason: "No game runtime" }]})
      };

    };
    const result = await executeRemoteBuild({
      project: { id: "p1", name: "Example", platform: "java", minecraftVersion: "1.21.1", loader: "fabric" },
      files: [{ path: "build.gradle", content: "plugins {}" }],
      validation: { valid: true }
    });
    assert.equal(result.status, "succeeded");
    assert.equal(result.runnerJobId, "job-123");
    assert.equal(result.tests[1].status, "not_run");
  });
});

test("remote runner rejects unsafe artifact paths", async () => {
  await withRunnerEnv(async () => {
    globalThis.fetch = async () => ({
      ok: true,
      text: async () => JSON.stringify({ protocolVersion: 1, status: "succeeded", logs: [], tests: [], artifactPath: "../secret.jar" })
    });
    await assert.rejects(() => executeRemoteBuild({
      project: { id: "p1", name: "Example", platform: "java" }, files: [], validation: {}
    }), /unsafe artifact path/i);
  });
});

test("remote runner refuses plain HTTP in production", async () => {
  await withRunnerEnv(async () => {
    process.env.BUILD_RUNNER_URL = "http://runner.example.test";
    await assert.rejects(() => executeRemoteBuild({
      project: { id: "p1", name: "Example", platform: "java" }, files: [], validation: {}
    }), /HTTPS/i);
  });
});

test("remote runner rejects oversized responses before parsing JSON", async () => {
  await withRunnerEnv(async () => {
    globalThis.fetch = async () => ({
      ok: true,
      headers: { get: () => String(10 * 1024 * 1024 + 1) },
      text: async () => { throw new Error("The oversized body should not be read."); }
    });
    await assert.rejects(() => executeRemoteBuild({
      project: { id: "p1", name: "Example", platform: "java" }, files: [], validation: {}
    }), /10 MiB/i);
  });
});


test("remote runner cancels streamed responses that exceed the size limit", async () => {
  await withRunnerEnv(async () => {
    let cancelled = false;
    globalThis.fetch = async () => ({
      ok: true,
      body: {
        getReader() {
          let sent = false;
          return {
            async read() {
              if (sent) return { done: true };
              sent = true;
              return { done: false, value: new Uint8Array(10 * 1024 * 1024 + 1) };
            },
            async cancel() { cancelled = true; },
            releaseLock() {}
          };
        }
      }
    });
    await assert.rejects(() => executeRemoteBuild({
      project: { id: "p1", name: "Example", platform: "java" }, files: [], validation: {}
    }), /10 MiB/i);
    assert.equal(cancelled, true);
  });
});
