export function validateJavaProject(project) {
  const issues = [];
  if (!["forge", "neoforge", "fabric"].includes(project.loader)) issues.push({ severity: "error", code: "JAVA_LOADER_REQUIRED", message: "Select Forge, NeoForge or Fabric for a Java project." });
  if (!project.minecraftVersion || project.minecraftVersion === "latest") issues.push({ severity: "warning", code: "MC_VERSION_UNPINNED", message: "Pin an exact Minecraft version before a reproducible release." });
  const mainMod = project.settings?.mainMod;
  if (!mainMod?.coordinates) issues.push({ severity: "warning", code: "MAIN_MOD_UNCONFIGURED", message: "The separately maintained main mod dependency is not configured. Generated add-on mods may not compile until its API coordinates are supplied." });
  return { platform: "java", valid: !issues.some(x => x.severity === "error"), issues, checks: [
    { name: "Loader selection", status: issues.some(x => x.code === "JAVA_LOADER_REQUIRED") ? "failed" : "passed" },
    { name: "Main mod dependency", status: mainMod?.coordinates ? "configured" : "not_run" },
    { name: "Gradle compilation", status: "not_run", reason: "Isolated Java build runner is not configured." },
    { name: "Minecraft gameplay", status: "not_run", reason: "A supported client/server runtime is required." }
  ] };
}

export function javaGradleCommand() {
  return ["gradle", "clean", "build", "--no-daemon", "--stacktrace"];
}
