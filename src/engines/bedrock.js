export function validateBedrockProject(project) {
  const issues = [];
  if (project.loader && project.loader !== "bedrock") issues.push({ severity: "error", code: "BEDROCK_LOADER_MISMATCH", message: "Bedrock projects use the Bedrock pack and Script API pipeline." });
  if (!project.minecraftVersion || project.minecraftVersion === "latest") issues.push({ severity: "warning", code: "MC_VERSION_UNPINNED", message: "Pin an exact Bedrock version and Script API target before publishing." });
  return { platform: "bedrock", valid: !issues.some(x => x.severity === "error"), issues, checks: [
    { name: "Pack manifest", status: "not_run", reason: "No pack files uploaded yet." },
    { name: "JSON validation", status: "not_run" },
    { name: "TypeScript compilation", status: "not_run" },
    { name: "Pack import", status: "not_run", reason: "Bedrock runtime is not configured." },
    { name: "Gameplay", status: "not_run", reason: "A supported Bedrock client/server runtime is required." }
  ] };
}
