# Isolated Build Runner Protocol v1

The web API never executes project code. A separately deployed runner must implement this protocol before compilation can be enabled.

## Required isolation

The runner is a separate security boundary, not another route inside the public web process. It must create a disposable sandbox per job, enforce CPU, memory, process, disk and wall-clock limits, deny access to host files and credentials, avoid mounting the Docker socket into build containers, and destroy the sandbox and workspace after artifact retention. Network access should be denied by default; if dependency downloads are enabled, use a controlled proxy/allowlist. The runner control plane must be isolated from the untrusted build process.

Do not set `BUILD_RUNNER_ENABLED=true` until the runner has been independently reviewed and deployed with these controls. A shared bearer token must be stored as a server secret and rotated. Use HTTPS.

## Request

The API sends `POST /v1/builds` with a bearer token and JSON body:
- `protocolVersion`: `1`
- `project`: id, name, platform (`java` or `bedrock`), minecraftVersion, loader, settings
- `files`: relative project paths and UTF-8 contents
- `validation`: static validation report
- `resourceHints.maxParallelBuilds`: requested concurrency hint from `MAX_PARALLEL_BUILDS`; the runner must enforce the actual global limit itself

Requests are limited to 20 MiB of source. The API timeout is configurable with `BUILD_TIMEOUT_MS` and capped at 30 minutes.

## Response

Return JSON with:
- `protocolVersion`: `1`
- `status`: `succeeded` or `failed`
- `jobId`: optional runner job identifier
- `artifactPath`: optional relative path in the runner's private artifact store
- `logs`: array of text lines
- `tests`: array of `{ name, status, reason? }`; status must be `passed`, `failed`, `not_run`, or `skipped`

The API validates the response before recording it. A runner response is not proof of Minecraft gameplay success: only report tests the runner actually performed. A Java compile or Bedrock pack validation must not be labelled as a gameplay test.

## Java job

Use the project's declared Forge, NeoForge or Fabric toolchain and exact Minecraft version. Resolve the separately maintained main-mod dependency only from configured trusted repositories. Never synthesize or replace that dependency. Run Gradle in the disposable sandbox and retain the JAR, source archive and logs in private artifact storage.

## Bedrock job

Validate pack layout and manifests, compile TypeScript when present, check script entry points and package resource/behavior packs. Emit `.mcpack` or `.mcaddon` artifacts as appropriate. Bedrock gameplay tests require a real compatible Bedrock runtime and must otherwise remain `not_run`.

## Deployment

The current Render web service is not the build sandbox. Deploy a dedicated runner control plane on infrastructure that supports disposable sandboxed jobs (for example a dedicated VM or a managed sandbox platform). Configure `BUILD_RUNNER_URL`, `BUILD_RUNNER_TOKEN` and then `BUILD_RUNNER_ENABLED=true` only after a security review. The web service must not receive Docker socket access.
