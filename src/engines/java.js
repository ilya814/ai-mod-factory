const SUPPORTED_LOADERS = new Set(["forge", "neoforge", "fabric"]);
const text = value => typeof value === "string" ? value : "";
const add = (issues, severity, code, message, path) => issues.push({ severity, code, message, ...(path ? { path } : {}) });

export function validateJavaProject(project = {}, files = []) {
  const issues = [];
  const paths = new Set(files.map(f => f.path));
  const content = new Map(files.map(f => [f.path, text(f.content)]));
  const loader = String(project.loader || "").toLowerCase();
  if (!SUPPORTED_LOADERS.has(loader)) add(issues, "error", "JAVA_LOADER_REQUIRED", "Select Forge, NeoForge or Fabric.");
  if (!/^\d+\.\d+(?:\.\d+)?$/.test(String(project.minecraftVersion || ""))) add(issues, "warning", "MC_VERSION_UNPINNED", "Set an exact Minecraft version for reproducible builds.");
  if (!paths.has("settings.gradle") && !paths.has("settings.gradle.kts")) add(issues, "error", "GRADLE_SETTINGS_MISSING", "The project needs settings.gradle or settings.gradle.kts.");
  if (!paths.has("build.gradle") && !paths.has("build.gradle.kts")) add(issues, "error", "GRADLE_BUILD_MISSING", "The project needs build.gradle or build.gradle.kts.");
  const metadata = loader === "forge" ? "src/main/resources/META-INF/mods.toml"
    : loader === "neoforge" ? "src/main/resources/META-INF/neoforge.mods.toml"
    : "src/main/resources/fabric.mod.json";
  if (paths.size && !paths.has(metadata)) add(issues, "error", "LOADER_METADATA_MISSING", "Required loader metadata file is missing.", metadata);
  if (!paths.size) add(issues, "warning", "PROJECT_FILES_EMPTY", "No source files have been generated yet.");
  const configuredCoordinates = process.env.JAVA_MAIN_MOD_COORDINATES?.trim();
  const mainMod = project.settings?.mainMod?.coordinates
    ? project.settings.mainMod
    : configuredCoordinates ? { coordinates: configuredCoordinates } : null;
  if (!mainMod?.coordinates) add(issues, "warning", "MAIN_MOD_UNCONFIGURED", "The separately maintained main mod dependency is not configured; add its Maven coordinates and API before compiling add-ons.");
  else if (!/^[A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+:[A-Za-z0-9_.+-]+$/.test(mainMod.coordinates)) add(issues, "error", "MAIN_MOD_COORDINATES_INVALID", "Main mod coordinates must use group:artifact:version.");
  for (const [path, value] of content) {
    if (/\.java$/.test(path) && /\b(class|interface|enum|record)\s+\w+/.test(value) && !/\bpackage\s+[\w.]+\s*;/.test(value)) {
      add(issues, "warning", "JAVA_PACKAGE_MISSING", "Java source has no package declaration; verify its intended package.", path);
    }
    if (value.includes("TODO_GENERATED_PLACEHOLDER")) add(issues, "warning", "PLACEHOLDER_CODE", "This file still contains a generation placeholder.", path);
  }
  const error = issues.some(x => x.severity === "error");
  return {
    platform: "java", valid: !error, issues,
    checks: [
      { name: "Loader selection", status: SUPPORTED_LOADERS.has(loader) ? "passed" : "failed" },
      { name: "Gradle project files", status: paths.has("build.gradle") || paths.has("build.gradle.kts") ? (paths.has("settings.gradle") || paths.has("settings.gradle.kts") ? "passed" : "failed") : "failed" },
      { name: "Loader metadata", status: paths.has(metadata) ? "passed" : paths.size ? "failed" : "not_run" },
      { name: "Main mod dependency", status: mainMod?.coordinates ? "configured" : "not_run" },
      { name: "Gradle compilation", status: "not_run", reason: "Compilation requires the isolated Java build runner." },
      { name: "Minecraft gameplay", status: "not_run", reason: "A supported client/server runtime is required." }
    ]
  };
}

export function javaGradleCommand() {
  return ["gradle", "clean", "build", "--no-daemon", "--stacktrace"];
}
