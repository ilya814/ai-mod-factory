import { createClient } from "@supabase/supabase-js";
import { nanoid } from "nanoid";
import { randomUUID } from "node:crypto";

const memory = { projects: [], builds: [], assets: [], files: [], assetContents: new Map(), projectBackups: [], discordLinkCodes: [], discordAccounts: [] };
const normalizeProject = p => ({ ...p, ownerId: p.owner_id ?? p.ownerId, minecraftVersion: p.minecraft_version ?? p.minecraftVersion });
const supabase = process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  : null;

async function query(table, action) {
  if (!supabase) return null;
  return action(supabase.from(table));
}
export const store = {
  async listProjects(ownerId) {
    const r = await query("projects", q => q.select("*").eq("owner_id", ownerId).order("created_at", { ascending: false }));
    if (r?.error) throw r.error;
    return r?.data?.map(normalizeProject) ?? memory.projects.filter(p => p.owner_id === ownerId || p.ownerId === ownerId);
  },
  async createProject(input) {
    const row = { id: nanoid(12), owner_id: input.ownerId, name: input.name, platform: input.platform,
      description: input.description, minecraft_version: input.minecraftVersion, loader: input.loader,
      settings: input.settings, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    const r = await query("projects", q => q.insert(row).select().single());
    if (r?.error) throw r.error;
    if (r?.data) return normalizeProject(r.data);
    const local = normalizeProject(row); memory.projects.unshift(local); return local;
  },
  async getProject(id, ownerId) {
    const r = await query("projects", q => q.select("*").eq("id", id).eq("owner_id", ownerId).maybeSingle());
    if (r?.error) throw r.error;
    return (r?.data ? normalizeProject(r.data) : memory.projects.find(p => p.id === id && (p.owner_id === ownerId || p.ownerId === ownerId))) ?? null;
  },
  async deleteProject(id, ownerId) {
    const r = await query("projects", q => q.delete().eq("id", id).eq("owner_id", ownerId));
    if (r?.error) throw r.error;
    memory.projects = memory.projects.filter(p => !(p.id === id && (p.owner_id === ownerId || p.ownerId === ownerId)));
  },
  async listBuilds(ownerId) {
    const projects = await this.listProjects(ownerId);
    const ids = projects.map(p => p.id);
    if (!ids.length) return [];
    const r = await query("builds", q => q.select("*").in("project_id", ids).order("created_at", { ascending: false }).limit(100));
    if (r?.error) throw r.error;
    return r?.data ?? memory.builds.filter(b => ids.includes(b.project_id));
  },
  async createBuild(projectId, platform, details = {}) {
    const row = { id: nanoid(12), project_id: projectId, platform, status: details.status || "queued",
      tests: details.tests || [], validation_report: details.validationReport || null,
      artifact_path: details.artifactPath || null, runner_job_id: details.runnerJobId || null,
      logs: details.logs || ["Build request received."], created_at: new Date().toISOString() };
    const r = await query("builds", q => q.insert(row).select().single());
    if (r?.error) throw r.error;
    if (r?.data) return r.data;
    memory.builds.unshift(row); return row;
  },
  async saveProjectFiles(projectId, files) {
    if (supabase && files.length) {
      const existing = await supabase.from("project_files").select("path,version").eq("project_id", projectId).in("path", files.map(file => file.path));
      if (existing.error) throw existing.error;
      const versions = new Map((existing.data || []).map(file => [file.path, file.version || 1]));
      const rows = files.map(file => ({ project_id: projectId, path: file.path, content: file.content, version: (versions.get(file.path) || 0) + 1 }));
      const r = await supabase.from("project_files").upsert(rows, { onConflict: "project_id,path" }).select();
      if (r.error) throw r.error;
      return r.data;
    }
    const rows = files.map(file => ({ project_id: projectId, path: file.path, content: file.content, version: 1 }));
    for (const row of rows) {
      const i = memory.files.findIndex(x => x.project_id === projectId && x.path === row.path);
      if (i >= 0) memory.files[i] = { ...row, version: memory.files[i].version + 1 };
      else memory.files.push(row);
    }
    return rows;
  },
  async listProjectFiles(projectId) {
    const r = await query("project_files", q => q.select("path,content,version,created_at").eq("project_id", projectId).order("path"));
    if (r?.error) throw r.error;
    return r?.data ?? memory.files.filter(x => x.project_id === projectId);
  },
  async listAssets(ownerId) {
    const r = await query("assets", q => q.select("*").eq("owner_id", ownerId).order("created_at", { ascending: false }).limit(100));
    if (r?.error) throw r.error;
    return r?.data ?? memory.assets.filter(a => a.owner_id === ownerId);
  },
  async uploadAsset({ ownerId, projectId = null, name, kind, contentType, buffer }) {
    const id = randomUUID();
    const storagePath = `${ownerId}/${id}/${name}`;
    const row = { id, owner_id: ownerId, project_id: projectId, name, kind, storage_path: storagePath,
      version: 1, visibility: "private", metadata: { contentType, size: buffer.length }, created_at: new Date().toISOString() };
    if (supabase) {
      const upload = await supabase.storage.from("ai-mod-factory-assets").upload(storagePath, buffer, { contentType, upsert: false });
      if (upload.error) throw upload.error;
      const saved = await supabase.from("assets").insert(row).select().single();
      if (saved.error) {
        await supabase.storage.from("ai-mod-factory-assets").remove([storagePath]);
        throw saved.error;
      }
      return saved.data;
    }
    memory.assets.unshift(row);
    memory.assetContents.set(id, { buffer: Buffer.from(buffer), contentType });
    return row;
  },
  async downloadAsset(id, ownerId) {
    const r = await query("assets", q => q.select("*").eq("id", id).eq("owner_id", ownerId).maybeSingle());
    if (r?.error) throw r.error;
    const asset = r?.data ?? memory.assets.find(a => a.id === id && a.owner_id === ownerId);
    if (!asset) return null;
    if (supabase) {
      const downloaded = await supabase.storage.from("ai-mod-factory-assets").download(asset.storage_path);
      if (downloaded.error) throw downloaded.error;
      return { asset, buffer: Buffer.from(await downloaded.data.arrayBuffer()), contentType: asset.metadata?.contentType || "application/octet-stream" };
    }
    const stored = memory.assetContents.get(id);
    return stored ? { asset, buffer: Buffer.from(stored.buffer), contentType: stored.contentType } : null;
  },
  async deleteAsset(id, ownerId) {
    const r = await query("assets", q => q.select("*").eq("id", id).eq("owner_id", ownerId).maybeSingle());
    if (r?.error) throw r.error;
    const asset = r?.data ?? memory.assets.find(a => a.id === id && a.owner_id === ownerId);
    if (!asset) return false;
    if (supabase) {
      const removed = await supabase.storage.from("ai-mod-factory-assets").remove([asset.storage_path]);
      if (removed.error) throw removed.error;
      const deleted = await supabase.from("assets").delete().eq("id", id).eq("owner_id", ownerId);
      if (deleted.error) throw deleted.error;
    }
    memory.assets = memory.assets.filter(a => a.id !== id || a.owner_id !== ownerId);
    memory.assetContents.delete(id);
    return true;
  },
  async createDiscordLinkCode(userId, codeHash, expiresAt) {
    const row = { user_id: userId, code_hash: codeHash, expires_at: expiresAt, used_at: null, created_at: new Date().toISOString() };
    const r = await query("discord_link_codes", q => q.insert(row).select("id,user_id,expires_at").single());
    if (r?.error) throw r.error;
    if (r?.data) return r.data;
    memory.discordLinkCodes = memory.discordLinkCodes.filter(x => x.user_id !== userId || x.used_at);
    memory.discordLinkCodes.push({ ...row, id: nanoid(12) });
    return row;
  },
  async consumeDiscordLinkCode(codeHash) {
    const now = new Date().toISOString();
    if (supabase) {
      const r = await supabase.from("discord_link_codes").update({ used_at: now })
        .eq("code_hash", codeHash).is("used_at", null).gt("expires_at", now)
        .select("user_id").maybeSingle();
      if (r.error) throw r.error;
      return r.data?.user_id ?? null;
    }
    const row = memory.discordLinkCodes.find(x => x.code_hash === codeHash && !x.used_at && x.expires_at > now);
    if (!row) return null;
    row.used_at = now;
    return row.user_id;
  },
  async getDiscordAccount(discordId) {
    const r = await query("discord_accounts", q => q.select("discord_id,user_id,linked_at").eq("discord_id", discordId).maybeSingle());
    if (r?.error) throw r.error;
    return r?.data ?? memory.discordAccounts.find(x => x.discord_id === discordId) ?? null;
  },
  async linkDiscordAccount(discordId, userId) {
    const row = { discord_id: discordId, user_id: userId, linked_at: new Date().toISOString() };
    const r = await query("discord_accounts", q => q.upsert(row, { onConflict: "discord_id" }).select().single());
    if (r?.error) throw r.error;
    if (r?.data) return r.data;
    const existing = memory.discordAccounts.findIndex(x => x.discord_id === discordId);
    if (existing >= 0) memory.discordAccounts[existing] = row;
    else memory.discordAccounts.push(row);
    return row;
  },
  async createProjectBackup(projectId, ownerId, reason = "Manual backup") {
    const files = await this.listProjectFiles(projectId);
    const row = { id: randomUUID(), project_id: projectId, created_by: ownerId, reason: String(reason).slice(0, 200),
      snapshot: files.map(file => ({ path: file.path, content: file.content, version: file.version || 1 })),
      created_at: new Date().toISOString() };
    const r = await query("project_backups", q => q.insert(row).select("id,project_id,created_by,reason,created_at").single());
    if (r?.error) throw r.error;
    if (r?.data) return r.data;
    memory.projectBackups.unshift(row);
    return { id: row.id, project_id: row.project_id, created_by: row.created_by, reason: row.reason, created_at: row.created_at };
  },
  async listProjectBackups(projectId, ownerId) {
    const r = await query("project_backups", q => q.select("id,project_id,created_by,reason,created_at")
      .eq("project_id", projectId).eq("created_by", ownerId).order("created_at", { ascending: false }));
    if (r?.error) throw r.error;
    return r?.data ?? memory.projectBackups.filter(b => b.project_id === projectId && b.created_by === ownerId)
      .map(({ id, project_id, created_by, reason, created_at }) => ({ id, project_id, created_by, reason, created_at }));
  },
  async restoreProjectBackup(projectId, backupId, ownerId) {
    const r = await query("project_backups", q => q.select("*").eq("id", backupId)
      .eq("project_id", projectId).eq("created_by", ownerId).maybeSingle());
    if (r?.error) throw r.error;
    const backup = r?.data ?? memory.projectBackups.find(b => b.id === backupId && b.project_id === projectId && b.created_by === ownerId);
    if (!backup || !Array.isArray(backup.snapshot)) return null;
    const current = await this.listProjectFiles(projectId);
    await this.createProjectBackup(projectId, ownerId, "Automatic backup before restore");
    const snapshotPaths = new Set(backup.snapshot.map(file => file.path));
    if (supabase) {
      const rows = backup.snapshot.map(file => ({
        project_id: projectId, path: file.path, content: file.content,
        version: (current.find(existing => existing.path === file.path)?.version || 0) + 1
      }));
      if (rows.length) {
        const saved = await supabase.from("project_files").upsert(rows, { onConflict: "project_id,path" });
        if (saved.error) throw saved.error;
      }
      const removedPaths = current.map(file => file.path).filter(path => !snapshotPaths.has(path));
      if (removedPaths.length) {
        const removed = await supabase.from("project_files").delete().eq("project_id", projectId).in("path", removedPaths);
        if (removed.error) throw removed.error;
      }
    } else {
      memory.files = memory.files.filter(file => file.project_id !== projectId || snapshotPaths.has(file.path));
      for (const file of backup.snapshot) {
        const old = current.find(existing => existing.path === file.path);
        const row = { project_id: projectId, path: file.path, content: file.content, version: (old?.version || 0) + 1 };
        const index = memory.files.findIndex(existing => existing.project_id === projectId && existing.path === file.path);
        if (index >= 0) memory.files[index] = row;
        else memory.files.push(row);
      }
    }
    return { id: backup.id, restoredFiles: backup.snapshot.length };
  }
};
