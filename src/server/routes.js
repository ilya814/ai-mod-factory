import express, { Router } from "express";
import { createHash, randomInt } from "node:crypto";
import { z } from "zod";
import { orchestrator } from "../core/orchestrator.js";
import { store } from "../core/store.js";
import { validateBedrockProject } from "../engines/bedrock.js";
import { validateJavaProject } from "../engines/java.js";
import { createBedrockStarterFiles, createJavaStarterFiles } from "../engines/scaffolder.js";
import { requestBuild } from "../engines/build-manager.js";
import { exportProject } from "../engines/exporter.js";
import { isSafeProjectPath } from "../core/project-path.js";
import { getPublicAuthConfig, requireAuth, requireDiscordBot } from "./auth.js";

export const apiRouter = Router();
const projectInput = z.object({
  name: z.string().trim().min(2).max(80),
  platform: z.enum(["java", "bedrock"]),
  description: z.string().max(4000).default(""),
  minecraftVersion: z.string().max(40).default("latest"),
  loader: z.enum(["forge", "neoforge", "fabric", "bedrock"]).optional(),
  settings: z.record(z.any()).default({})
});

apiRouter.get("/health", (_req, res) => res.json({ ok: true, service: "ai-mod-factory", time: new Date().toISOString() }));
apiRouter.get("/auth/config", (_req, res) => res.json(getPublicAuthConfig()));
apiRouter.post("/discord/link", requireDiscordBot, async (req, res, next) => {
  try {
    const code = z.string().regex(/^\d{8}$/).parse(req.body?.code);
    const existing = await store.getDiscordAccount(req.discordId);
    if (existing) return res.status(409).json({ error: "This Discord account is already linked. Contact support to change the link." });
    const codeHash = createHash("sha256").update(code).digest("hex");
    const userId = await store.consumeDiscordLinkCode(codeHash);
    if (!userId) return res.status(400).json({ error: "Link code is invalid, expired or already used. Generate a new code in your account settings." });
    await store.linkDiscordAccount(req.discordId, userId);
    res.json({ linked: true });
  } catch (e) { next(e); }
});
apiRouter.use(requireAuth);
apiRouter.post("/discord/link-code", async (req, res, next) => {
  try {
    const code = String(randomInt(10000000, 100000000));
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const codeHash = createHash("sha256").update(code).digest("hex");
    await store.createDiscordLinkCode(req.user.id, codeHash, expiresAt);
    res.json({ code, expiresAt, expiresInSeconds: 600, codeLength: 8 });
  } catch (e) { next(e); }
});
apiRouter.get("/workers", (_req, res) => res.json({ workers: orchestrator.listWorkers() }));
apiRouter.get("/projects", async (req, res, next) => {
  try { res.json({ projects: await store.listProjects(req.user.id) }); } catch (e) { next(e); }
});
apiRouter.post("/projects", async (req, res, next) => {
  try {
    const input = projectInput.parse(req.body);
    const project = await store.createProject({ ...input, ownerId: req.user.id });
    res.status(201).json({ project });
  } catch (e) { next(e); }
});
apiRouter.put("/projects/:id/files", async (req, res, next) => {
  try {
    const project = await store.getProject(req.params.id, req.user.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const files = z.array(z.object({ path: z.string().min(1).max(240), content: z.string().max(500000) })).max(100).parse(req.body?.files);
    if (files.some(f => !isSafeProjectPath(f.path))) return res.status(400).json({ error: "Invalid file path" });
    const existingFiles = await store.listProjectFiles(project.id);
    if (existingFiles.length) await store.createProjectBackup(project.id, req.user.id, "Automatic backup before file edit");
    const saved = await store.saveProjectFiles(project.id, files);
    res.json({ saved: saved.length });
  } catch (e) { next(e); }
});
apiRouter.post("/projects/:id/scaffold", async (req, res, next) => {
  try {
    const project = await store.getProject(req.params.id, req.user.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const existingFiles = await store.listProjectFiles(project.id);
    if (existingFiles.length) return res.status(409).json({ error: "Dit project bevat al bestanden. Maak eerst een back-up en gebruik AI Mod Creator om bestaande bestanden uit te breiden." });
    const scaffoldSettings = z.object({
      loaderPluginVersion: z.string().regex(/^[A-Za-z0-9.+_-]{1,40}$/).optional(),
      loaderVersion: z.string().regex(/^[A-Za-z0-9.+_-]{1,40}$/).optional(),
      mappingsVersion: z.string().regex(/^[A-Za-z0-9.+_-]{1,60}$/).optional(),
      fabricApiVersion: z.string().regex(/^[A-Za-z0-9.+_-]{1,60}$/).or(z.literal("")).optional(),
      javaVersion: z.union([z.literal(17), z.literal(21)]).optional()
    }).parse(req.body?.settings || {});
    const scaffoldProject = { ...project, settings: { ...(project.settings || {}), ...scaffoldSettings } };
    const files = project.platform === "java"
      ? createJavaStarterFiles(scaffoldProject)
      : createBedrockStarterFiles(project);
    const saved = await store.saveProjectFiles(project.id, files);
    const report = project.platform === "java"
      ? validateJavaProject(project, saved)
      : validateBedrockProject(project, saved);
    res.status(201).json({
      scaffolded: saved.length,
      report,
      message: project.platform === "java"
        ? "Java-bronstructuur aangemaakt. Configureer nog de exacte loader-Gradle-plugin en dependencies; er is nog geen speelbare mod gebouwd."
        : "Behavior Pack en Resource Pack basis aangemaakt en statisch gevalideerd."
    });
  } catch (e) { next(e); }
});
apiRouter.get("/projects/:id/files", async (req, res, next) => {
  try {
    const project = await store.getProject(req.params.id, req.user.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    res.json({ files: await store.listProjectFiles(project.id) });
  } catch (e) { next(e); }
});
apiRouter.get("/projects/:id/export", async (req, res, next) => {
  try {
    const project = await store.getProject(req.params.id, req.user.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const files = await store.listProjectFiles(project.id);
    const artifact = await exportProject(project, files, String(req.query.format || (project.platform === "bedrock" ? "pack" : "source")));
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${artifact.filename}"`);
    res.setHeader("Content-Length", artifact.buffer.length);
    res.send(artifact.buffer);
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message, report: e.report });
    next(e);
  }
});
apiRouter.post("/projects/:id/duplicate", async (req, res, next) => {
  try {
    const source = await store.getProject(req.params.id, req.user.id);
    if (!source) return res.status(404).json({ error: "Project not found." });
    const copy = await store.createProject({
      ownerId: req.user.id,
      name: `${source.name} (copy)`.slice(0, 80),
      platform: source.platform,
      description: source.description || "",
      minecraftVersion: source.minecraftVersion || "latest",
      loader: source.loader,
      settings: source.settings || {}
    });
    const files = await store.listProjectFiles(source.id);
    if (files.length) await store.saveProjectFiles(copy.id, files.map(({ path, content }) => ({ path, content })));
    res.status(201).json({ project: copy, copiedFiles: files.length });
  } catch (e) { next(e); }
});
apiRouter.get("/projects/:id", async (req, res, next) => {
  try {
    const project = await store.getProject(req.params.id, req.user.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    res.json({ project });
  } catch (e) { next(e); }
});
apiRouter.delete("/projects/:id", async (req, res, next) => {
  try { await store.deleteProject(req.params.id, req.user.id); res.status(204).end(); } catch (e) { next(e); }
});
apiRouter.get("/projects/:id/backups", async (req, res, next) => {
  try {
    const project = await store.getProject(req.params.id, req.user.id);
    if (!project) return res.status(404).json({ error: "Project not found." });
    res.json({ backups: await store.listProjectBackups(project.id, req.user.id) });
  } catch (e) { next(e); }
});
apiRouter.post("/projects/:id/backups", async (req, res, next) => {
  try {
    const project = await store.getProject(req.params.id, req.user.id);
    if (!project) return res.status(404).json({ error: "Project not found." });
    const reason = z.string().trim().min(1).max(200).default("Manual backup").parse(req.body?.reason ?? "Manual backup");
    const backup = await store.createProjectBackup(project.id, req.user.id, reason);
    res.status(201).json({ backup });
  } catch (e) { next(e); }
});
apiRouter.post("/projects/:id/backups/:backupId/restore", async (req, res, next) => {
  try {
    const project = await store.getProject(req.params.id, req.user.id);
    if (!project) return res.status(404).json({ error: "Project not found." });
    const restored = await store.restoreProjectBackup(project.id, req.params.backupId, req.user.id);
    if (!restored) return res.status(404).json({ error: "Backup not found." });
    res.json({ restored });
  } catch (e) { next(e); }
});
apiRouter.post("/projects/:id/validate", async (req, res, next) => {
  try {
    const project = await store.getProject(req.params.id, req.user.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const files = await store.listProjectFiles(project.id);
    const report = project.platform === "java" ? validateJavaProject(project, files) : validateBedrockProject(project, files);
    res.json({ report });
  } catch (e) { next(e); }
});
apiRouter.post("/projects/:id/ai", async (req, res, next) => {
  try {
    const prompt = z.string().min(1).max(12000).parse(req.body?.prompt);
    const project = await store.getProject(req.params.id, req.user.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const projectFiles = await store.listProjectFiles(project.id);
    const result = await orchestrator.run({ project, prompt, requestedBy: req.user.id, files: projectFiles });
    if (result.generatedFiles?.length) {
      if (projectFiles.length) await store.createProjectBackup(project.id, req.user.id, "Automatic backup before AI-generated changes");
      await store.saveProjectFiles(project.id, result.generatedFiles);
    }
    res.json(result);
  } catch (e) { next(e); }
});
apiRouter.get("/builds", async (req, res, next) => {
  try { res.json({ builds: await store.listBuilds(req.user.id) }); } catch (e) { next(e); }
});
apiRouter.post("/projects/:id/builds", async (req, res, next) => {
  try {
    const project = await store.getProject(req.params.id, req.user.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const files = await store.listProjectFiles(project.id);
    const result = await requestBuild(project, files);
    res.status(result.status === "validation_failed" ? 422 : 202).json(result);
  } catch (e) { next(e); }
});
apiRouter.post("/assets/upload", express.raw({ type: "application/octet-stream", limit: "6mb" }), async (req, res, next) => {
  try {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) return res.status(400).json({ error: "Upload body is empty." });
    const kind = z.enum(["texture", "model", "animation", "sound", "particles", "gui", "icon", "other"]).parse(req.get("x-asset-kind"));
    let originalName;
    try { originalName = decodeURIComponent(req.get("x-asset-name") || ""); } catch { return res.status(400).json({ error: "Invalid asset filename." }); }
    const safeName = originalName.split(/[\\/]/).pop().replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
    const extension = safeName.toLowerCase().split(".").pop();
    const mimeTypes = {
      png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
      json: "application/json", mcmeta: "application/json", gltf: "model/gltf+json",
      glb: "model/gltf-binary", obj: "text/plain", mtl: "text/plain",
      ogg: "audio/ogg", wav: "audio/wav", mp3: "audio/mpeg", txt: "text/plain"
    };
    if (!safeName || safeName.startsWith(".") || !mimeTypes[extension]) {
      return res.status(400).json({ error: "Unsupported asset file type. Use PNG/JPG/WebP, JSON, GLTF/GLB/OBJ, OGG/WAV/MP3 or TXT." });
    }
    const projectId = req.get("x-project-id") || null;
    if (projectId && !(await store.getProject(projectId, req.user.id))) return res.status(404).json({ error: "Project not found." });
    const asset = await store.uploadAsset({
      ownerId: req.user.id, projectId, name: safeName, kind,
      contentType: mimeTypes[extension], buffer: req.body
    });
    res.status(201).json({ asset });
  } catch (e) { next(e); }
});
apiRouter.get("/assets/:id/download", async (req, res, next) => {
  try {
    const downloaded = await store.downloadAsset(req.params.id, req.user.id);
    if (!downloaded) return res.status(404).json({ error: "Asset not found." });
    res.setHeader("Content-Type", downloaded.contentType);
    res.setHeader("Content-Disposition", `attachment; filename="${downloaded.asset.name.replace(/["\\\\]/g, "_")}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.send(downloaded.buffer);
  } catch (e) { next(e); }
});
apiRouter.delete("/assets/:id", async (req, res, next) => {
  try {
    const deleted = await store.deleteAsset(req.params.id, req.user.id);
    if (!deleted) return res.status(404).json({ error: "Asset not found." });
    res.status(204).end();
  } catch (e) { next(e); }
});
apiRouter.get("/assets", async (req, res, next) => {
  try { res.json({ assets: await store.listAssets(req.user.id) }); } catch (e) { next(e); }
});
apiRouter.use((err, _req, res, _next) => {
  const status = err.name === "ZodError" ? 400 : err.type === "entity.too.large" ? 413 : Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
  const safeMessage = status === 400 ? "Invalid request" : status === 413 ? "Upload exceeds the 6 MB limit" : status === 500 ? "Internal server error" : String(err.message || "Request failed").slice(0, 600);
  res.status(status).json({ error: safeMessage, details: status === 400 ? err.issues : undefined });
});
