import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.SUPABASE_URL;
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;

export function getPublicAuthConfig() {
  if (!supabaseUrl || !publishableKey) return { enabled: false };
  return { enabled: true, databaseReady: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY), url: supabaseUrl, publishableKey };
}

export async function requireAuth(req, res, next) {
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
