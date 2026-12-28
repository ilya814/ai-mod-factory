import test from "node:test";
import assert from "node:assert/strict";
import { orchestrator } from "../src/core/orchestrator.js";

const project = { id: "test-project", name: "Test Mod", platform: "java", loader: "forge", minecraftVersion: "1.20.1", settings: {} };
const originalEnv = { provider: process.env.AI_PROVIDER, base: process.env.AI_BASE_URL, key: process.env.AI_API_KEY, model: process.env.AI_MODEL };
function setAiEnv() {
  process.env.AI_PROVIDER = "openai";
  process.env.AI_BASE_URL = "https://api.openai.com/v1";
  process.env.AI_API_KEY = "test-key";
  process.env.AI_MODEL = "gpt-4o-mini";
}
function restoreEnv() {
  for (const [key, value] of [["AI_PROVIDER", originalEnv.provider], ["AI_BASE_URL", originalEnv.base], ["AI_API_KEY", originalEnv.key], ["AI_MODEL", originalEnv.model]]) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
}

test("worker registry exposes least-privilege specialist roles", () => {
  const list = orchestrator.listWorkers();
  assert.ok(list.some(worker => worker.id === "developer"));
  assert.ok(list.some(worker => worker.id === "bedrock-developer"));
  assert.ok(list.every(worker => Array.isArray(worker.permissions)));
});

test("AI generation remains disabled without provider credentials", async () => {
  delete process.env.AI_API_KEY;
  delete process.env.AI_MODEL;
  const result = await orchestrator.run({ project, prompt: "Add a magic item" });
  assert.equal(result.status, "needs_ai_provider");
  assert.deepEqual(result.generatedFiles, []);
  restoreEnv();
});

test("OpenAI structured output is parsed and returned as generated source", async () => {
  setAiEnv();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://api.openai.com/v1/chat/completions");
    const request = JSON.parse(options.body);
    assert.equal(request.response_format.type, "json_schema");
    assert.equal(request.response_format.json_schema.strict, true);
    return new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({
      summary: "Adds a test item", files: [{ path: "src/main/java/example/TestItem.java", content: "class TestItem {}" }], warnings: []
    }) } }] }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const result = await orchestrator.run({ project, prompt: "Add a test item" });
    assert.equal(result.status, "generated");
    assert.equal(result.generatedFiles[0].path, "src/main/java/example/TestItem.java");
    assert.match(result.safety, /not executed|niet uitgevoerd/i);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv();
  }
});

test("unsafe generated paths are rejected before files can be saved", async () => {
  setAiEnv();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({
    summary: "unsafe", files: [{ path: "../.env", content: "SECRET=bad" }], warnings: []
  }) } }] }), { status: 200 });
  try {
    await assert.rejects(() => orchestrator.run({ project, prompt: "Create a file" }), /ongeldig of onveilig|beschermd bestand/i);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv();
  }
});

test("malformed structured output is rejected before project files can be saved", async () => {
  setAiEnv();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({
    summary: "Invalid warnings", files: [], warnings: [42]
  }) } }] }), { status: 200 });
  try {
    await assert.rejects(() => orchestrator.run({ project, prompt: "Review this mod" }), /uitvoerformaat/i);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv();
  }
});

test("provider authentication failures are mapped to safe actionable errors", async () => {
  setAiEnv();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: "invalid_api_key" } }), { status: 401 });
  try {
    await assert.rejects(async () => orchestrator.run({ project, prompt: "Create a file" }), error => {
      assert.equal(error.status, 502);
      assert.match(error.message, /API-sleutel/);
      assert.doesNotMatch(error.message, /invalid_api_key/);
      return true;
    });
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv();
  }
});
