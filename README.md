# AI Mod Factory

AI Mod Factory is a web platform and Discord bot for creating Minecraft Java mods and Bedrock add-ons from natural-language instructions.

## Current implementation

This repository contains the first integrated platform foundation:
- Responsive Dutch/English/French/German dashboard.
- Node.js API with project, worker, build and health endpoints.
- Shared worker orchestration with least-privilege task scopes.
- Java project validation/build adapter (Gradle) and Bedrock pack validation/export adapter.
- Build history and logs persisted through Supabase when configured; local development fallback otherwise.
- Discord slash-command bot using the same API.
- Supabase schema for accounts, projects, builds, assets, activity and permissions.
- Render deployment blueprint and GitHub Actions checks.

**Important:** this is a working foundation, not a claim that every advanced feature is production-ready. Minecraft gameplay tests require real supported game/server runtimes. The engine reports unavailable tests as not-run, never as passed. AI generation requires an AI provider to be configured. Java mods that use your separate main mod must declare its coordinates/API; this repository does not recreate that main mod.

## Run locally
1. Install Node.js 20+.
2. Copy `.env.example` to `.env` and fill in the values you have.
3. Run `npm install`.
4. Run `npm run dev`.
5. Open http://localhost:3000.

## Deploy
- Render: create a Web Service from this repository; the included `render.yaml` describes the service.
- Supabase: run `supabase/schema.sql` in the SQL editor, then configure the environment variables.
- Discord: create an application/bot, invite it with `bot` and `applications.commands` scopes, then configure the bot variables. Register commands with `npm run discord:register`.

## Security notes
Never commit secrets. The first scaffold does not yet include end-user authentication, full project-level authorization, production RLS policies, or isolated build execution. Treat it as a development preview: do not expose private user data or enable public project creation on a production deployment until Supabase Auth/JWT verification, ownership checks and restrictive RLS policies are completed. The service-role key must remain server-only. Build execution is disabled unless an isolated runner is configured. Do not expose a Docker socket or execute untrusted generated code in the API process. Production builds must run in disposable containers with CPU, memory, disk, time and network limits.

## Project structure
- `src/server`: HTTP API and middleware
- `src/core`: orchestration, workers and shared services
- `src/engines`: Java and Bedrock adapters
- `src/discord`: Discord bot
- `public`: dashboard
- `supabase`: database schema
