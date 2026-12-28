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


## Environment variables

Configure these values in Vercel Project Settings → Environment Variables. Select Production, Preview and Development where appropriate. Never put secret values in GitHub or browser code.

| Variable | Purpose | Where to get it |
| --- | --- | --- |
| `NODE_ENV` | Runtime mode; use `production` on hosting. | Set manually; Vercel also supplies its own platform context. |
| `PORT` | Local Node.js server port. | Choose a free local port; Vercel manages hosted ports. |
| `APP_URL` | Allowed website origin for API CORS. | Your deployed Vercel domain, e.g. `https://<project>.vercel.app`. |
| `SUPABASE_URL` | Supabase project endpoint. | Supabase → Project Settings → API. Already set in `.env.example`. |
| `SUPABASE_PUBLISHABLE_KEY` | Public key used for Supabase Auth. | Supabase → Project Settings → API Keys → Publishable key. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only database/storage key; bypasses RLS. | Supabase → Project Settings → API Keys → Secret keys → service-role secret. Never expose it. |
| `SUPABASE_ANON_KEY` | Legacy fallback if no publishable key is set. | Supabase → Project Settings → API Keys → legacy anon key, if shown. Normally leave blank. |
| `AI_PROVIDER` | AI provider adapter. OpenAI is the default; OpenAI-compatible endpoints are also supported. | Use `openai` or `openai-compatible`. |
| `AI_BASE_URL` | API base URL. OpenAI defaults to `https://api.openai.com/v1`; compatible providers need their own URL. | Your chosen AI provider's API documentation/dashboard. |
| `AI_API_KEY` | Secret key for that AI provider. | Create an API key in that provider's developer dashboard. Keep it server-side. |
| `AI_MODEL` | Model identifier accepted by that provider. The example defaults to `gpt-4o-mini`. | Provider's model list/API documentation. |
| `DISCORD_TOKEN` | Discord bot token. | Discord Developer Portal → Applications → your app → Bot → Reset Token/Copy. |
| `DISCORD_CLIENT_ID` | Discord application ID. | Discord Developer Portal → your app → General Information → Application ID. |
| `DISCORD_GUILD_ID` | Optional test server ID for instant guild command registration. | Discord → enable Developer Mode → right-click your server → Copy Server ID. Leave blank for global commands. |
| `DISCORD_API_TOKEN` | Private shared token between bot and API. | Generate your own long random secret; use the same value on both services. |
| `DISCORD_API_BASE_URL` | Optional full API URL used by the bot. | Your Vercel deployment URL, e.g. `https://<project>.vercel.app`; otherwise leave blank to use host/port fallback. |
| `DISCORD_API_HOST` | Optional hostname for a separately hosted API. | The API host supplied by your hosting provider. Only used when base URL is blank. |
| `DISCORD_API_PORT` | Port for the host/port fallback. | Set to the API service's listening port; local default is `10000`. |
| `BUILD_RUNNER_ENABLED` | Explicitly enables remote build execution. | Keep `false` until a secured isolated runner exists. |
| `BUILD_RUNNER_URL` | HTTPS endpoint of the isolated build runner. | Supplied by the runner hosting/deployment. Not available until one is deployed. |
| `BUILD_RUNNER_TOKEN` | Secret bearer token for the runner. | Generate a long random secret and configure the identical value on the runner. |
| `BUILD_TIMEOUT_MS` | Maximum request timeout in milliseconds (capped at 30 minutes). | Choose a value; default `900000` (15 minutes). |
| `MAX_PARALLEL_BUILDS` | Concurrency hint sent to the isolated runner. | Choose a number; default `3`. The runner must enforce it globally. |
| `JAVA_MAIN_MOD_COORDINATES` | Optional default Maven coordinates for your separately maintained Java main mod (`group:artifact:version`). | Get the coordinates from your main mod's Maven publication/build configuration. Project-specific settings override this value. |

`API_BASE_URL` is not required by the website; browser requests use relative `/api` paths. The Discord bot can use `DISCORD_API_BASE_URL`, or fall back to `DISCORD_API_HOST` + `DISCORD_API_PORT`.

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
