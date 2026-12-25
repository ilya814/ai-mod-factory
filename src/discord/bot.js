import "dotenv/config";
import { Client, GatewayIntentBits, Events } from "discord.js";
const token = process.env.DISCORD_TOKEN;
if (!token) throw new Error("DISCORD_TOKEN is missing.");
const apiHost = process.env.DISCORD_API_HOST;
const internalApi = apiHost ? `http://${apiHost}:${process.env.DISCORD_API_PORT || "10000"}` : "http://localhost:3000";
const api = (process.env.DISCORD_API_BASE_URL || process.env.API_BASE_URL || internalApi).replace(/\/$/, "");
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

function botHeaders(interaction) {
  if (!process.env.DISCORD_API_TOKEN) throw new Error("DISCORD_API_TOKEN is missing.");
  return { "x-factory-bot-token": process.env.DISCORD_API_TOKEN, "x-discord-user-id": interaction.user.id };
}

client.once(Events.ClientReady, c => console.log(`AI Mod Factory bot online as ${c.user.tag}`));
client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isChatInputCommand()) return;
  await interaction.deferReply({ ephemeral: true });
  try {
    if (interaction.commandName === "factory") return interaction.editReply("AI Mod Factory is online. Use /link first, then /projects, /create, /workers or /build.");
    if (interaction.commandName === "link") {
      const code = interaction.options.getString("code", true);
      const r = await fetch(`${api}/api/discord/link`, { method: "POST", headers: { "content-type": "application/json", "x-factory-bot-token": process.env.DISCORD_API_TOKEN || "", "x-discord-user-id": interaction.user.id }, body: JSON.stringify({ code }) });
      const data = await r.json();
      return interaction.editReply(r.ok ? "Je Discord-account is gekoppeld. Je kunt nu je websiteprojecten via deze bot gebruiken." : `Koppelen mislukt: ${data.error || "controleer je code"}`);
    }
    const headers = botHeaders(interaction);
    if (interaction.commandName === "projects") {
      const r = await fetch(`${api}/api/projects`, { headers });
      const data = await r.json();
      return interaction.editReply(r.ok ? (data.projects?.length ? data.projects.map(p => `• **${p.name}** (${p.platform}) — \`${p.id}\``).join("\n") : "Nog geen projecten gevonden.") : (data.error || "Account niet gekoppeld."));
    }
    if (interaction.commandName === "workers") {
      const r = await fetch(`${api}/api/workers`, { headers });
      const data = await r.json();
      return interaction.editReply(r.ok ? data.workers.map(w => `• **${w.name}** — ${w.capabilities.join(", ")}`).join("\n") : (data.error || "Account niet gekoppeld."));
    }
    if (interaction.commandName === "ask") {
      const projectId = interaction.options.getString("project_id", true);
      const prompt = interaction.options.getString("prompt", true);
      const r = await fetch(`${api}/api/projects/${encodeURIComponent(projectId)}/ai`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ prompt }) });
      const data = await r.json();
      if (!r.ok) return interaction.editReply(data.error || "AI-opdracht mislukt.");
      const changed = data.generatedFiles?.length || 0;
      const warnings = Array.isArray(data.warnings) && data.warnings.length ? "\nWaarschuwingen: " + data.warnings.slice(0, 3).join("; ") : "";
      const reply = `**${data.status || "done"}** — ${data.summary || data.message || "Opdracht verwerkt."}\nGewijzigde bestanden: ${changed}.${warnings}\nCode is gegenereerd, maar nog niet gebouwd of gameplay-getest.`;
      return interaction.editReply(reply.slice(0, 1900));
    }
    if (interaction.commandName === "create") {
      const name = interaction.options.getString("name", true);
      const platform = interaction.options.getString("platform", true);
      const r = await fetch(`${api}/api/projects`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ name, platform, description: "", minecraftVersion: "latest", loader: platform === "bedrock" ? "bedrock" : undefined }) });
      const data = await r.json();
      return interaction.editReply(r.ok ? `Project aangemaakt: **${data.project.name}** — ID \`${data.project.id}\`` : `Fout: ${data.error || "project kon niet worden aangemaakt"}`);
    }
    if (interaction.commandName === "build") {
      const id = interaction.options.getString("project_id", true);
      const r = await fetch(`${api}/api/projects/${encodeURIComponent(id)}/builds`, { method: "POST", headers });
      const data = await r.json();
      return interaction.editReply(r.ok ? `Build \`${data.build.id}\` status: **${data.build.status}**. ${data.message}` : `Fout: ${data.error || "project niet gevonden"}`);
    }
    return interaction.editReply("Onbekend commando.");
  } catch (e) { return interaction.editReply(`API niet bereikbaar: ${e.message}`); }
});
client.login(token);
