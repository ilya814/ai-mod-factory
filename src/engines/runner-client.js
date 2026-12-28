import { isSafeProjectPath } from "../core/project-path.js";

const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
const MAX_RUNNER_RESPONSE_BYTES = 10 * 1024 * 1024;
const ALLOWED_TEST_STATES = new Set(["passed", "failed", "not_run", "skipped"]);

function runnerConfig() {
  const rawUrl = process.env.BUILD_RUNNER_URL;
  const token = process.env.BUILD_RUNNER_TOKEN;
  if (!rawUrl || !token) return null;
  let url;
  try { url = new URL(rawUrl); } catch { throw new Error("BUILD_RUNNER_URL must be a valid URL."); }
  const local = ["localhost", "127.0.0.1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && process.env.NODE_ENV !== "production")) {
    throw new Error("The build runner must use HTTPS outside local development.");
  }
  if (url.username || url.password || url.search || url.hash) throw new Error("BUILD_RUNNER_URL must not contain credentials, query parameters or fragments.");
  return { baseUrl: url.toString().replace(/\/$/, ""), token };
}

export function isBuildRunnerConfigured() {
  return Boolean(process.env.BUILD_RUNNER_URL && process.env.BUILD_RUNNER_TOKEN && process.env.BUILD_RUNNER_ENABLED === "true");
}

export async function executeRemoteBuild({ project, files, validation }) {
  if (!isBuildRunnerConfigured()) return { configured: false };
  const config = runnerConfig();
  const sourceBytes = files.reduce((total, file) => total + Buffer.byteLength(file.path) + Buffer.byteLength(file.content), 0);
  if (sourceBytes > MAX_SOURCE_BYTES) throw new Error("Project source exceeds the 20 MiB runner request limit.");
  const timeout = Math.min(Math.max(Number(process.env.BUILD_TIMEOUT_MS || 900000), 10000), 1800000);
  const response = await fetch(config.baseUrl + "/v1/builds", {
    method: "POST",
    headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json" },
    body: JSON.stringify({
      protocolVersion: 1,
      project: {
        id: project.id, name: project.name, platform: project.platform,
        minecraftVersion: project.minecraftVersion, loader: project.loader,
        settings: project.settings || {}
      },
      files: files.map(({ path, content }) => ({ path, content })),
      validation,
      resourceHints: {
        maxParallelBuilds: Math.min(Math.max(Number(process.env.MAX_PARALLEL_BUILDS || 3), 1), 20)
      }
    }),
    signal: AbortSignal.timeout(timeout)
  });
  if (!response.ok) throw new Error(`Build runner returned HTTP ${response.status}.`);
  const declaredBytes = Number(response.headers?.get?.("content-length") || 0);
  if (declaredBytes > MAX_RUNNER_RESPONSE_BYTES) throw new Error("Build runner response exceeds the 10 MiB limit.");
  let responseText;
  if (response.body?.getReader) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let received = 0;
    let text = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > MAX_RUNNER_RESPONSE_BYTES) {
          await reader.cancel();
          throw new Error("Build runner response exceeds the 10 MiB limit.");
        }
        text += decoder.decode(value, { stream: true });
      }
      responseText = text + decoder.decode();
    } finally {
      reader.releaseLock?.();
    }
  } else {
    responseText = await response.text();
    if (Buffer.byteLength(responseText, "utf8") > MAX_RUNNER_RESPONSE_BYTES) throw new Error("Build runner response exceeds the 10 MiB limit.");
  }
  let result;
  try { result = JSON.parse(responseText); } catch { throw new Error("Build runner returned invalid JSON."); }
  if (result?.protocolVersion !== 1 || !["succeeded", "failed"].includes(result.status)) {
    throw new Error("Build runner returned an invalid protocol response.");
  }
  if (!Array.isArray(result.logs) || !Array.isArray(result.tests) ||
      result.tests.some(test => !test || typeof test.name !== "string" || !ALLOWED_TEST_STATES.has(test.status))) {
    throw new Error("Build runner returned invalid logs or test results.");
  }
  if (result.artifactPath !== undefined &&
      (typeof result.artifactPath !== "string" || result.artifactPath.length > 500 || !isSafeProjectPath(result.artifactPath))) {
    throw new Error("Build runner returned an unsafe artifact path.");
  }
  return {
    configured: true,
    status: result.status,
    runnerJobId: typeof result.jobId === "string" ? result.jobId.slice(0, 120) : null,
    artifactPath: result.artifactPath || null,
    logs: result.logs.filter(line => typeof line === "string").slice(0, 2000).map(line => line.slice(0, 4000)),
    tests: result.tests.slice(0, 200).map(test => ({
      name: test.name.slice(0, 160), status: test.status,
      ...(typeof test.reason === "string" ? { reason: test.reason.slice(0, 1000) } : {})
    }))
  };
}
