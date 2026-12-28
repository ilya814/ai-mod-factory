const SUPPORTED_LOADERS = new Set(["forge", "neoforge", "fabric"]);
const text = value => typeof value === "string" ? value : "";
const add = (issues, severity, code, message, path) => issues.push({ severity, code, message, ...(path ? { path } : {}) });

function hasLoaderPlugin(loader, buildScript) {
  const source = text(buildScript);
  if (loader === "forge") return /net\\.minecraftforge\\.gradle|forgegradle/i.test(source);
  if (loader === "neoforge") return /net\\.neoforged\\.moddev\\.gradle|moddev\\.gradle/i.test(source);
  if (loader === "fabric") return /fabric-loom|fabric-loom-remap/i.test(source);
  return false;
}

export function validateJavaProject(project = {}, files = []) {
  const issues = [];
  const paths = new Set(files.map(f => f.path));
  const content = new Map(files.map(f => [f.path, text(f.content)]));
  const loader = String(project.loader || "").toLowerCase();
  if (!SUPPORTED_LOADERS.has(loader)) add(issues, "error", "JAVA_LOADER_REQUIRED", "Select Forge, NeoForge or Fabric.");
  if (!/^\\d+\\.\\d+(?:\\.\\d+)?$/.test(String(project.minecraftVersion || ""))) add(issues, "warning", "MC_VERSION_UNPINNED", "Set an exact Minecraft version for reproducible builds.");
  const buildPath = paths.has("build.gradle") ? "build.gradle" : paths.has("build.gradle.kts") ? "build.gradle.kts" : null;
  const settingsPath = paths.has("settings.gradle") ? "settings.gradle" : paths.has("settings.gradle.kts") ? "settings.gradle.kts" : null;
  if (!settingsPath) add(issues, "error", "GRADLE_SETTINGS_MISSING", "The project needs settings.gradle or settings.gradle.kts.");
  if (!buildPath) add(issues, "error", "GRADLE_BUILD_MISSING", "The project needs build.gradle or build.gradle.kts.");
  const buildScript = buildPath ? content.get(buildPath) : "";
  const loaderPluginConfigured = hasLoaderPlugin(loader, buildScript);
  if (SUPPORTED_LOADERS.has(loader) && buildPath && !loaderPluginConfigured) {
    add(issues, "error", "LOADER_GRADLE_PLUGIN_MISSING", "The Gradle build does not declare the selected Minecraft loader plugin.", buildPath);
  }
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
  else if (buildPath && !new RegExp(mainMod.coordinates.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")).test(buildScript)) {
    add(issues, "warning", "MAIN_MOD_DEPENDENCY_NOT_DECLARED", "Main mod coordinates are configured but are not declared in the Gradle dependencies block.", buildPath);
  }
  for (const [path, value] of content) {
    if (/\\.java$/.test(path) && /\\b(class|interface|enum|record)\\s+\\w+/.test(value) && !/\\bpackage\\s+[\\w.]+\\s*;/.test(value)) {
      add(issues, "warning", "JAVA_PACKAGE_MISSING", "Java source has no package declaration; verify its intended package.", path);
    }
    if (value.includes("TODO_GENERATED_PLACEHOLDER")) add(issues, "warning", "PLACEHOLDER_CODE", "This file still contains a generation placeholder.", path);
  }
  const error = issues.some(x => x.severity === "error");
  return {
    platform: "java", valid: !error, issues,
    checks: [
      { name: "Loader selection", status: SUPPORTED_LOADERS.has(loader) ? "passed" : "failed" },
      { name: "Gradle project files", status: buildPath && settingsPath ? "passed" : "failed" },
      { name: "Loader Gradle plugin", status: loaderPluginConfigured ? "passed" : buildPath ? "failed" : "not_run" },
      { name: "Loader metadata", status: paths.has(metadata) ? "passed" : paths.size ? "failed" : "not_run" },
      { name: "Main mod dependency", status: mainMod?.coordinates ? (buildPath && buildScript.includes(mainMod.coordinates) ? "configured" : "not_run") : "not_run" },
      { name: "Gradle compilation", status: "not_run", reason: "Compilation requires the isolated Java build runner." },
      { name: "Minecraft gameplay", status: "not_run", reason: "A supported client/server runtime is required." }
    ]
  };
}

export function javaGradleCommand() {
  return ["gradle", "clean", "build", "--no-daemon", "--stacktrace"];
}
