# AI Mod Factory isolated build runner

This is a separate control-plane service. It requires a dedicated Linux VM with Docker installed. Do not deploy it inside the public web API process or on a shared server with unrelated workloads.

## Security model

- The runner API is authenticated with `BUILD_RUNNER_TOKEN`.
- Each job gets a disposable workspace and artifact directory.
- Job containers use `--network none`, read-only root filesystem, no-new-privileges, dropped Linux capabilities, non-root UID, and CPU, memory and PID limits.
- Only the job workspace and artifact directory are mounted into the build container. The Docker socket is never mounted into a job.
- The host runner process controls Docker and must be treated as privileged infrastructure. Keep it on a dedicated VM, firewall its API, and do not expose the Docker daemon.
- Workspaces are deleted after the job. The current protocol returns artifact metadata only; durable artifact delivery/storage still needs a private object-storage integration before users can download build outputs.

## Build image

Set `RUNNER_BUILD_IMAGE` to a trusted, immutable image containing Java 21, Gradle, Node.js (for Bedrock tooling), zip, and the exact dependency caches required by projects. The default image is intentionally a placeholder and must be built and published before running jobs.

The job network is disabled. Consequently, Gradle cannot download plugins or dependencies at runtime. Before enabling real Java builds, provision a controlled dependency mirror/cache and implement a narrowly allowlisted network path, or prewarm all required dependencies in the trusted build image. Do not simply enable unrestricted container networking.

## Run

Build and publish the runner service image from this directory, then run it on the dedicated VM with the Docker socket available to the control-plane process only. Configure:

- `BUILD_RUNNER_TOKEN`: long random secret, identical to the web API secret.
- `RUNNER_BUILD_IMAGE`: trusted immutable build image.
- `RUNNER_WORK_ROOT`: private writable workspace directory.
- `RUNNER_MEMORY_LIMIT`, `RUNNER_CPU_LIMIT`, `RUNNER_PIDS_LIMIT`.
- `RUNNER_MAX_CONCURRENT` and `RUNNER_JOB_TIMEOUT_MS`.

Expose port 8787 only behind HTTPS termination and a firewall. Do not turn on `BUILD_RUNNER_ENABLED` in the website until the runner image, dependency strategy, firewall, secrets, and artifact storage have been verified.
