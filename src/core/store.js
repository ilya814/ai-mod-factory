import { createClient } from "@supabase/supabase-js";
import { nanoid } from "nanoid";

const memory = { projects: [], builds: [], assets: [] };
const supabase = process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  : null;

async function query(table, action) {
  if (!supabase) return null;
  return action(supabase.from(table));
}
export const store = {
  async listProjects() {
    const r = await query("projects", q => q.select("*").order("created_at", { ascending: false }));
    if (r?.error) throw r.error;
    return r?.data?.map(p => ({ ...p, ownerId: p.owner_id, minecraftVersion: p.minecraft_version })) ?? memory.projects;
  },
  async createProject(input) {
    const row = { id: nanoid(12), owner_id: input.ownerId, name: input.name, platform: input.platform,
      description: input.description, minecraft_version: input.minecraftVersion, loader: input.loader,
      settings: input.settings, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    const r = await query("projects", q => q.insert(row).select().single());
    if (r?.error) throw r.error;
    if (r?.data) return r.data;
    memory.projects.unshift(row); return row;
  },
  async getProject(id) {
    const r = await query("projects", q => q.select("*").eq("id", id).maybeSingle());
    if (r?.error) throw r.error;
    return r?.data ?? memory.projects.find(p => p.id === id) ?? null;
  },
  async deleteProject(id) {
    const r = await query("projects", q => q.delete().eq("id", id));
    if (r?.error) throw r.error;
    memory.projects = memory.projects.filter(p => p.id !== id);
  },
  async listBuilds() {
    const r = await query("builds", q => q.select("*").order("created_at", { ascending: false }).limit(100));
    if (r?.error) throw r.error;
    return r?.data ?? memory.builds;
  },
  async createBuild(projectId, platform) {
    const row = { id: nanoid(12), project_id: projectId, platform, status: "queued", tests: [], logs: ["Build request received.", "Execution is disabled until a sandbox runner is configured."], created_at: new Date().toISOString() };
    const r = await query("builds", q => q.insert(row).select().single());
    if (r?.error) throw r.error;
    if (r?.data) return r.data;
    memory.builds.unshift(row); return row;
  },
  async listAssets() {
    const r = await query("assets", q => q.select("*").order("created_at", { ascending: false }).limit(100));
    if (r?.error) throw r.error;
    return r?.data ?? memory.assets;
  }
};
