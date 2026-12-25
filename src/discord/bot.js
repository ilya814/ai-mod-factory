import "dotenv/config";
import { Client, GatewayIntentBits, Events } from "discord.js";
const token = process.env.DISCORD_TOKEN;
if (!token) throw new Error("DISCORD_TOKEN is missing.");
const api = (process.env.DISCORD_API_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
client.once(Events.ClientReady, c => console.log(`AI Mod Factory bot online as ${c.user.tag}`));
client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isChatInputCommand()) return;
  await interaction.deferReply({ ephemeral: true });
  try {
    if (interaction.commandName === "factory") return interaction.editReply("AI Mod Factory is online. Use /projects, /create, /workers or /build.");
    if (interaction.commandName === "projects") {
      const r = await fetch(`${api}/api/projects`);
      const data = await r.json();
      return interaction.editReply(data.projects?.length ? data.projects.map(p => `• **${p.name}** (${p.platform}) — \`${p.id}\``).join("\n") : "Nog geen projecten gevonden.");
    }
    if (interaction.commandName === "workers") {
      const r = await fetch(`${api}/api/workers`);
      const data = await r.json();
      return interaction.editReply(data.workers.map(w => `• **${w.name}** — ${w.capabilities.join(", ")}`).join("\n"));
    }
    if (interaction.commandName === "create") {
      const name = interaction.options.getString("name", true);
      const platform = interaction.options.getString("platform", true);
      const r = await fetch(`${api}/api/projects`, { method: "POST", headers: { "content-type": "application/json", "x-user-id": interaction.user.id }, body: JSON.stringify({ name, platform, description: "", minecraftVersion: "latest", loader: platform === "bedrock" ? "bedrock" : undefined }) });
      const data = await r.json();
      return interaction.editReply(r.ok ? `Project aangemaakt: **${data.project.name}** — ID \`${data.project.id}\`` : `Fout: ${data.error || "project kon niet worden aangemaakt"}`);
    }
    if (interaction.commandName === "build") {
      const id = interaction.options.getString("project_id", true);
      const r = await fetch(`${api}/api/projects/${encodeURIComponent(id)}/builds`, { method: "POST" });
      const data = await r.json();
      return interaction.editReply(r.ok ? `Build \`${data.build.id}\` status: **${data.build.status}**. ${data.message}` : `Fout: ${data.error}`);
    }
    return interaction.editReply("Onbekend commando.");
  } catch (e) { return interaction.editReply(`API niet bereikbaar: ${e.message}`); }
});
client.login(token);
