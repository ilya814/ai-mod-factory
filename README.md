# AI Mod Factory

AI Mod Factory is a web platform and Discord bot for creating Minecraft Java mods and Bedrock add-ons from natural-language instructions.

## Current implementation

This repository contains the first integrated platform foundation:
- Responsive Dutch/English/French/German dashboard.
- Node.js API with project, worker, build and health endpoints.
- Shared worker orchestration with least-privilege task scopes.
- Java project validation for Forge, NeoForge and Fabric, including Gradle files, loader metadata and the separate main-mod dependency.
- Bedrock pack validation for JSON, manifests, UUIDs, module versions and script entry paths.
- Validation-first build history with persisted reports, issue details and explicit `not_run` test states.
- Project file versions, strict relative-path validation, automatic pre-edit/AI snapshots, backup history and restore points.
- Private Asset Library uploads/downloads/deletion through Supabase Storage, with per-user bucket policies and a 6 MiB standard-upload cap.
- Java/Bedrock source ZIP downloads and validated Bedrock `.mcpack` / `.mcaddon` packaging.
- Discord slash-command bot using the same API, with one-time eight-digit account linking so linked users share website projects and build history.
- Supabase Auth email/password sign-in and sign-up screen, server-side JWT verification, owner-scoped project/build/asset access, and owner-based RLS policy definitions.
- Vercel serverless deployment configuration and GitHub Actions checks.

**Important:** this is a working foundation, not a claim that every advanced feature is production-ready. The build endpoint performs static validation and can dispatch to a separately deployed isolated runner through protocol v1 (see `docs/build-runner-protocol.md`). If that runner is not configured, execution stays blocked. The web API never runs Gradle, TypeScript or generated code itself. Minecraft gameplay tests require real supported game/server runtimes. The engine reports unavailable tests as not-run, never as passed. AI generation requires an AI provider to be configured. Java mods that use your separate main mod must declare its coordinates/API; this repository does not recreate that main mod.

## Run locally
1. Install Node.js 20+.
2. Copy `.env.example` to `.env` and fill in the values you have.
3. Run `npm install`.
4. Run `npm run dev`.
5. Open http://localhost:3000.

## Deploy
- Vercel: import this GitHub repository into Vercel. The root `vercel.json` routes the website and API through the Express application in `api/index.js`.
- Supabase: the dedicated AI Mod Factory project is `vkcrihzrffjyouzabnqn` in `eu-central-1` (Frankfurt). Its schema, owner-scoped RLS policies and private `ai-mod-factory-assets` bucket have already been applied and verified. Do not apply this schema to Infinity Studio or another project.
- Discord: create an application/bot, invite it with `bot` and `applications.commands` scopes, configure `DISCORD_TOKEN`, `DISCORD_CLIENT_ID` and the same random `DISCORD_API_TOKEN` on the API and bot services. Register commands with `npm run discord:register`. The bot supports `/link`, `/projects`, `/create`, `/workers`, `/ask` and `/build`. In the website Settings page generate an eight-digit link code, then run `/link code:<code>` in Discord.

## Security notes
Never commit secrets. Configure `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (or legacy `SUPABASE_ANON_KEY`) and the server-only `SUPABASE_SERVICE_ROLE_KEY`. When Supabase Auth is configured, the dashboard requires an account session and the API verifies bearer tokens with Supabase Auth; project, build and asset queries are scoped to the authenticated owner. The SQL schema defines owner-based RLS policies as defense in depth; these are already applied to the dedicated AI Mod Factory project. The `.env.example` contains the project URL and publishable key. Configure production secrets in Vercel Project Settings → Environment Variables; never commit them to GitHub. You must still add `SUPABASE_SERVICE_ROLE_KEY` as a private server environment variable from the Supabase project's API Keys settings; never put this secret in GitHub or browser code. Do not point this app at an unrelated Supabase project. The local demo identity is available only outside production when Supabase is not configured. Discord account linking uses short-lived, single-use hashed codes and a shared server-side bot token. Apply the updated schema to the correct Supabase project before enabling it. Keep `DISCORD_API_TOKEN` secret and identical only on the API and bot services. Build execution requires a separately deployed runner implementing protocol v1; setting `BUILD_RUNNER_ENABLED` alone is not sufficient. Do not enable it until the runner is secured and reviewed. Do not expose a Docker socket or execute untrusted generated code in the API process. Production builds must run in disposable containers with CPU, memory, disk, time and network limits.

## Project structure
- `src/server`: HTTP API and middleware
- `src/core`: orchestration, workers and shared services
- `src/engines`: Java and Bedrock adapters
- `src/discord`: Discord bot
- `public`: dashboard
- `supabase`: database schema
