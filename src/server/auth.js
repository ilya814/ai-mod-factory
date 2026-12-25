import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { store } from "../core/store.js";

const supabaseUrl = process.env.SUPABASE_URL;
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;

function secretMatches(candidate, expected) {
  if (!candidate || !expected) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function getPublicAuthConfig() {
  if (!supabaseUrl || !publishableKey) return { enabled: false };
  return { enabled: true, databaseReady: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY), url: supabaseUrl, publishableKey };
}

export function requireDiscordBot(req, res, next) {
  const token = req.get("x-factory-bot-token") || "";
  const discordId = req.get("x-discord-user-id") || "";
  if (!secretMatches(token, process.env.DISCORD_API_TOKEN) || !/^\d{17,20}$/.test(discordId)) {
    return res.status(401).json({ error: "Invalid Discord bot credentials." });
  }
  req.discordId = discordId;
  return next();
}

export async function requireAuth(req, res, next) {
  const botToken = req.get("x-factory-bot-token") || "";
  const discordId = req.get("x-discord-user-id") || "";
  if (botToken && secretMatches(botToken, process.env.DISCORD_API_TOKEN)) {
    if (!/^\d{17,20}$/.test(discordId)) return res.status(401).json({ error: "Invalid Discord identity." });
    try {
      const account = await store.getDiscordAccount(discordId);
      if (!account?.user_id) return res.status(403).json({ error: "Link your Discord account to AI Mod Factory before using bot commands." });
      req.user = { id: account.user_id, email: null, mode: "discord", discordId };
      return next();
    } catch {
      return res.status(503).json({ error: "Discord account lookup is unavailable." });
    }
  }

  const header = req.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) {
    if (process.env.NODE_ENV !== "production" && !supabaseUrl) {
      req.user = { id: "local-demo", email: null, mode: "local" };
      return next();
    }
    return res.status(401).json({ error: "Authentication required." });
  }

  if (!supabaseUrl || !publishableKey) {
    return res.status(503).json({ error: "Supabase Auth is not configured on this server." });
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return res.status(503).json({ error: "Supabase database service key is not configured on this server." });
  }

  try {
    const client = createClient(supabaseUrl, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user?.id) {
      return res.status(401).json({ error: "Your session is invalid or expired. Sign in again." });
    }
    req.user = { id: data.user.id, email: data.user.email || null, mode: "supabase" };
    return next();
  } catch {
    return res.status(401).json({ error: "Unable to verify your session." });
  }
}
