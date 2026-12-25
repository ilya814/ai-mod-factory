import { store } from "../core/store.js";

export async function requestBuild(project) {
  // A real runner must be an isolated disposable environment. Never execute generated code in this API process.
  const build = await store.createBuild(project.id, project.platform);
  if (process.env.BUILD_RUNNER_ENABLED !== "true" || !process.env.BUILD_RUNNER_URL || !process.env.BUILD_RUNNER_TOKEN) {
    return { ...build, status: "blocked", message: "No isolated build runner configured; no code was executed." };
  }
  return { ...build, status: "queued", message: "Runner integration is not yet enabled in this deployment." };
}
