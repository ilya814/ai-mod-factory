import http from "node:http";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, writeFile, rm, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import os from "node:os";

const PORT = Number(process.env.PORT || 8787);
const TOKEN = process.env.BUILD_RUNNER_TOKEN || "";
const ROOT = process.env.RUNNER_WORK_ROOT || path.join(os.tmpdir(), "nex-mod-runner");
const ARTIFACT_ROOT = process.env.RUNNER_ARTIFACT_ROOT || path.join(ROOT, "retained-artifacts");
const IMAGE = process.env.RUNNER_BUILD_IMAGE || "ghcr.io/ilya814/ai-mod-factory-build-image:latest";
const MAX_BODY = 20 * 1024 * 1024;
const MAX_FILES = 100;
const MAX_FILE = 500_000;
const MAX_LOG = 2 * 1024 * 1024;
const JOB_TIMEOUT = Math.min(Math.max(Number(process.env.RUNNER_JOB_TIMEOUT_MS || 900000), 10000), 1800000);
const MEMORY = process.env.RUNNER_MEMORY_LIMIT || "4g";
const CPUS = process.env.RUNNER_CPU_LIMIT || "2";
const PIDS = String(Math.min(Math.max(Number(process.env.RUNNER_PIDS_LIMIT || 256), 32), 1024));
let active = 0;
const MAX_CONCURRENT = Math.min(Math.max(Number(process.env.RUNNER_MAX_CONCURRENT || 2), 1), 8);

function send(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(data), "cache-control": "no-store" });
  res.end(data);
}
function equalSecret(actual, expected) {
  if (!actual || !expected) return false;
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
function safePath(value) {
  if (typeof value !== "string" || !value || value.length > 240 || value.includes("\\") || value.startsWith("/") || /^[A-Za-z]:/.test(value)) return false;
  const parts = value.split("/");
  return parts.every(part => part && part !== "." && part !== ".." && !part.startsWith("."));
}
async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error("Request exceeds 20 MiB."), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw Object.assign(new Error("Invalid JSON body."), { status: 400 }); }
}
function runDocker(args, timeoutMs) {
  return new Promise(resolve => {
    const child = spawn("docker", args, { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    let timedOut = false;
    const append = chunk => {
      output += chunk.toString("utf8");
      if (Buffer.byteLength(output) > MAX_LOG) output = output.slice(-MAX_LOG);
    };
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGTERM"); setTimeout(() => child.kill("SIGKILL"), 5000).unref(); }, timeoutMs);
    child.on("error", error => { clearTimeout(timer); resolve({ code: 127, output: error.message, timedOut: false }); });
    child.on("close", code => { clearTimeout(timer); resolve({ code: code ?? 1, output, timedOut }); });
  });
}
async function executeBuild(body) {
  const jobId = randomUUID();
  const jobRoot = await mkdtemp(path.join(ROOT, "job-"));
  const source = path.join(jobRoot, "source");
  const artifacts = path.join(ARTIFACT_ROOT, jobId);
  await mkdir(source, { recursive: true });
  await mkdir(artifacts, { recursive: true });
  try {
    let total = 0;
    for (const file of body.files) {
      if (!file || !safePath(file.path) || typeof file.content !== "string" || Buffer.byteLength(file.content) > MAX_FILE) throw Object.assign(new Error("Invalid or oversized project file."), { status: 400 });
      total += Buffer.byteLength(file.content);
      if (total > MAX_BODY) throw Object.assign(new Error("Project source exceeds the request limit."), { status: 413 });
      const destination = path.join(source, file.path);
      if (!destination.startsWith(source + path.sep)) throw Object.assign(new Error("Unsafe project path."), { status: 400 });
      await mkdir(path.dirname(destination), { recursive: true });
      await writeFile(destination, file.content, { encoding: "utf8", flag: "wx", mode: 0o600 });
    }
    const platform = body.project.platform;
    if (!["java", "bedrock"].includes(platform)) throw Object.assign(new Error("Unsupported platform."), { status: 400 });
    const script = platform === "java"
      ? 'if [ -f ./gradlew ]; then chmod +x ./gradlew && ./gradlew --no-daemon build; elif [ -f ./build.gradle ] || [ -f ./build.gradle.kts ]; then gradle --no-daemon build; else echo "No Gradle build file found"; exit 20; fi'
      : 'if [ -d ./behavior_pack ] && [ -d ./resource_pack ]; then mkdir -p /artifacts; zip -qr /artifacts/' + jobId + '.mcaddon behavior_pack resource_pack; elif [ -d ./behavior_pack ]; then zip -qr /artifacts/' + jobId + '.mcpack behavior_pack; else echo "Bedrock pack folders not found"; exit 21; fi';
    const args = [
      "run", "--rm", "--name", "nex-build-" + jobId,
      "--network", "none", "--read-only", "--cap-drop", "ALL",
      "--security-opt", "no-new-privileges:true",
      "--pids-limit", PIDS, "--memory", MEMORY, "--cpus", CPUS,
      "--tmpfs", "/tmp:rw,noexec,nosuid,size=512m",
      "--user", "10001:10001",
      "--env", "HOME=/tmp", "--workdir", "/workspace",
      "--volume", source + ":/workspace:rw",
      "--volume", artifacts + ":/artifacts:rw",
      IMAGE, "sh", "-lc", script
    ];
    const result = await runDocker(args, JOB_TIMEOUT);
    const files = [];
    for (const name of await import("node:fs/promises").then(fs => fs.readdir(artifacts))) {
      const filePath = path.join(artifacts, name);
      const info = await stat(filePath);
      if (info.isFile() && info.size <= 100 * 1024 * 1024) files.push({ name, size: info.size });
    }
    const succeeded = result.code === 0 && !result.timedOut && files.length > 0;
    return {
      protocolVersion: 1, status: succeeded ? "succeeded" : "failed", jobId,
      ...(files[0] ? { artifactPath: "artifacts/" + jobId + "/" + files[0].name } : {}),
      logs: (result.output || "").split(/\r?\n/).filter(Boolean).slice(-2000),
      tests: [
        { name: platform === "java" ? "Gradle build" : "Bedrock pack packaging", status: succeeded ? "passed" : "failed", reason: result.timedOut ? "Build timed out." : undefined },
        { name: "Minecraft gameplay", status: "not_run", reason: "No live Minecraft runtime is attached to this isolated runner." }
      ]
    };
  } finally {
    await rm(jobRoot, { recursive: true, force: true });
  }
}
const server = http.createServer(async (req, res) => {
  const artifactMatch = req.method === "GET" ? req.url.match(/^\\/v1\\/artifacts\\/([0-9a-f-]{36})\\/([A-Za-z0-9._-]{1,160})$/i) : null;
  if (artifactMatch) {
    const auth = req.headers.authorization || "";
    if (!equalSecret(auth.startsWith("Bearer ") ? auth.slice(7) : "", TOKEN)) return send(res, 401, { error: "Unauthorized." });
    const [, jobId, filename] = artifactMatch;
    if (!TOKEN || !/^[0-9a-f-]{36}$/i.test(jobId) || !/\\.(jar|zip|mcpack|mcaddon)$/i.test(filename)) return send(res, 404, { error: "Artifact not found." });
    const filePath = path.join(ARTIFACT_ROOT, jobId, filename);
    try {
      const info = await stat(filePath);
      if (!info.isFile() || info.size > 100 * 1024 * 1024) return send(res, 404, { error: "Artifact not found." });
      res.writeHead(200, { "content-type": "application/octet-stream", "content-length": info.size, "content-disposition": 'attachment; filename="' + filename.replace(/["\\\\]/g, "_") + '"', "cache-control": "private, no-store" });
      createReadStream(filePath).pipe(res);
      return;
    } catch { return send(res, 404, { error: "Artifact not found." }); }
  }
  if (req.method === "GET" && req.url === "/health") return send(res, 200, { ok: true, service: "ai-mod-factory-runner", active, maxConcurrent: MAX_CONCURRENT });
  if (req.method !== "POST" || req.url !== "/v1/builds") return send(res, 404, { error: "Not found." });
  const auth = req.headers.authorization || "";
  if (!equalSecret(auth.startsWith("Bearer ") ? auth.slice(7) : "", TOKEN)) return send(res, 401, { error: "Unauthorized." });
  if (!TOKEN) return send(res, 503, { error: "Runner token is not configured." });
  if (active >= MAX_CONCURRENT) return send(res, 429, { error: "Runner is at capacity." });
  active++;
  try {
    const body = await readJson(req);
    if (body?.protocolVersion !== 1 || !body.project || !Array.isArray(body.files) || body.files.length > MAX_FILES) return send(res, 400, { error: "Invalid protocol v1 request." });
    const result = await executeBuild(body);
    return send(res, 200, result);
  } catch (error) {
    return send(res, error.status || 500, { error: String(error.message || "Runner failed").slice(0, 500) });
  } finally { active--; }
});
await mkdir(ROOT, { recursive: true });
await mkdir(ARTIFACT_ROOT, { recursive: true });
server.listen(PORT, "0.0.0.0", () => {
  if (!TOKEN) process.stderr.write("WARNING: BUILD_RUNNER_TOKEN is not configured; build endpoint will reject requests.\\n");
  process.stdout.write("AI Mod Factory isolated runner listening on " + PORT + "\\n");
});
