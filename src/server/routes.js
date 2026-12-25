import { Router } from "express";\nimport { createHash, randomInt } from "node:crypto";
import { z } from "zod";
import { orchestrator } from "../core/orchestrator.js";
import { store } from "../core/store.js";
import { validateBedrockProject } from "../engines/bedrock.js";
import { validateJavaProject } from "../engines/java.js";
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
    const code = z.string().regex(/^\\d{6}$/).parse(req.body?.code);
    const existing = await store.getDiscordAccount(req.discordId);
    if (existing) return res.status(existing.user_id === req.body?.userId ? 200 : 409).json({ error: "This Discord account is already linked. Contact support to change the link." });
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
    const code = String(randomInt(100000, 1000000));
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const codeHash = createHash("sha256").update(code).digest("hex");
    await store.createDiscordLinkCode(req.user.id, codeHash, expiresAt);
    res.json({ code, expiresAt, expiresInSeconds: 600 });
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
    const saved = await store.saveProjectFiles(project.id, files);
    res.json({ saved: saved.length });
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
    if (result.generatedFiles?.length) await store.saveProjectFiles(project.id, result.generatedFiles);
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
apiRouter.get("/assets", async (req, res, next) => {
  try { res.json({ assets: await store.listAssets(req.user.id) }); } catch (e) { next(e); }
});
apiRouter.use((err, _req, res, _next) => {
  const status = err.name === "ZodError" ? 400 : 500;
  res.status(status).json({ error: status === 400 ? "Invalid request" : "Internal server error", details: status === 400 ? err.issues : undefined });
});
