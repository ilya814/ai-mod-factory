import { store } from "../core/store.js";
import { validateBedrockProject } from "./bedrock.js";
import { validateJavaProject } from "./java.js";
import { executeRemoteBuild } from "./runner-client.js";

export async function requestBuild(project, files = []) {
  const report = project.platform === "java"
    ? validateJavaProject(project, files)
    : validateBedrockProject(project, files);
  const logs = [
    "Build request received.",
    `Project: ${project.name} (${project.platform})`,
    `Source files inspected: ${files.length}`,
    report.valid ? "Static validation completed." : "Static validation failed; build execution stopped."
  ];
  if (!report.valid) {
    logs.push("Compilation and runtime tests were not started because static validation failed.");
    const build = await store.createBuild(project.id, project.platform, {
      status: "validation_failed", validationReport: report, tests: report.checks, logs
    });
    return { build, status: "validation_failed", validation: report,
      message: "Project validation found errors. Fix the reported issues before a build can continue. No generated code was executed." };
  }

  try {
    const runner = await executeRemoteBuild({ project, files, validation: report });
    if (!runner.configured) {
      logs.push("No isolated remote runner is configured. No generated code was executed.");
      logs.push("Compilation, pack processing and gameplay tests remain not_run.");
      const build = await store.createBuild(project.id, project.platform, {
        status: "blocked", validationReport: report, tests: report.checks, logs
      });
      return { build, status: "blocked", validation: report,
        message: "Static validation passed, but execution remains blocked until a secured isolated runner is deployed and configured." };
    }
    logs.push(...runner.logs);
    const build = await store.createBuild(project.id, project.platform, {
      status: runner.status, validationReport: report, tests: runner.tests, logs,
      artifactPath: runner.artifactPath, runnerJobId: runner.runnerJobId
    });
    return { build, status: runner.status, validation: report,
      message: runner.status === "succeeded" ? "The isolated runner completed the build." : "The isolated runner reported a build failure. Review the saved logs." };
  } catch (error) {
    logs.push("Isolated runner error: " + String(error.message || error).slice(0, 1000));
    logs.push("Build stopped safely. No fallback execution was attempted in the web API.");
    const build = await store.createBuild(project.id, project.platform, {
      status: "runner_error", validationReport: report, tests: report.checks, logs
    });
    return { build, status: "runner_error", validation: report,
      message: "The isolated runner could not complete the request. The source was not executed by the web API." };
  }
}
