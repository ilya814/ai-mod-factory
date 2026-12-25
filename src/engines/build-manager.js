import { store } from "../core/store.js";
import { validateBedrockProject } from "./bedrock.js";
import { validateJavaProject } from "./java.js";

export async function requestBuild(project, files = []) {
  const report = project.platform === "java"
    ? validateJavaProject(project, files)
    : validateBedrockProject(project, files);
  const logs = [
    "Build request received.",
    `Project: ${project.name} (${project.platform})`,
    `Source files inspected: ${files.length}`,
    report.valid ? "Static validation completed." : "Static validation failed; build execution stopped.",
    "Minecraft compilation and gameplay tests have not run."
  ];
  const status = report.valid ? "blocked" : "validation_failed";
  const build = await store.createBuild(project.id, project.platform, {
    status, validationReport: report, tests: report.checks, logs
  });
  return {
    build,
    status,
    validation: report,
    message: report.valid
      ? "Static checks passed. Actual compilation is blocked until a disposable isolated build runner is implemented and configured. No generated code was executed."
      : "Project validation found errors. Fix the reported issues before a build can continue. No generated code was executed."
  };
}
