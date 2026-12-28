import { randomUUID } from "node:crypto";

const safeName = value => String(value || "New Mod").trim().replace(/[^a-zA-Z0-9 _-]/g, "").slice(0, 60) || "New Mod";
const slug = value => safeName(value).toLowerCase().replace(/\s+/g, "-");
const javaPackage = value => "com.nexmod." + slug(value).replace(/-/g, "_");

function json(value) { return JSON.stringify(value, null, 2) + "\n"; }

export function createJavaStarterFiles(project) {
  const name = safeName(project.name);
  const modId = slug(name).replace(/-/g, "_");
  const pkg = javaPackage(name);
  const loader = String(project.loader || "").toLowerCase();
  if (!["forge", "neoforge", "fabric"].includes(loader)) throw new Error("Selecteer eerst Forge, NeoForge of Fabric.");
  const version = /^\d+\.\d+(?:\.\d+)?$/.test(String(project.minecraftVersion || "")) ? project.minecraftVersion : "1.20.1";
  const metadataPath = loader === "fabric" ? "src/main/resources/fabric.mod.json"
    : loader === "neoforge" ? "src/main/resources/META-INF/neoforge.mods.toml"
    : "src/main/resources/META-INF/mods.toml";
  const metadata = loader === "fabric"
    ? json({ schemaVersion: 1, id: modId, version: "1.0.0", name, description: project.description || "A Minecraft mod created with AI Mod Factory.", authors: ["AI Mod Factory"], environment: "*", entrypoints: { main: [pkg + ".ModEntrypoint"] }, depends: { fabricloader: ">=0.15.0", minecraft: version, java: ">=17" } })
    : loader === "forge"
      ? 'modLoader="javafml"\nloaderVersion="[47,)"\nlicense="All Rights Reserved"\n\n[[mods]]\nmodId="' + modId + '"\nversion="1.0.0"\ndisplayName="' + name.replace(/"/g, "") + '"\ndescription="""\n' + (project.description || "A Minecraft mod created with AI Mod Factory.").replace(/"""/g, "") + '\n"""\n'
      : 'modLoader="javafml"\nloaderVersion="[2,)"\nlicense="All Rights Reserved"\n\n[[mods]]\nmodId="' + modId + '"\nversion="1.0.0"\ndisplayName="' + name.replace(/"/g, "") + '"\ndescription="""\n' + (project.description || "A Minecraft mod created with AI Mod Factory.").replace(/"""/g, "") + '\n"""\n';
  const settings = project.settings || {};
  const pluginVersion = String(settings.loaderPluginVersion || "").trim();
  const loaderVersion = String(settings.loaderVersion || "").trim();
  const javaVersion = Number(settings.javaVersion || 17);
  const configured = Boolean(pluginVersion && loaderVersion && Number.isInteger(javaVersion));
  let build;
  let entrypoint;
  if (configured && loader === "forge") {
    build = 'buildscript { repositories { maven { url = "https://maven.minecraftforge.net" }; mavenCentral() }; dependencies { classpath "net.minecraftforge.gradle:ForgeGradle:' + pluginVersion + '" } }\n' +
      'apply plugin: "net.minecraftforge.gradle"\napply plugin: "eclipse"\n\n' +
      'group = "' + pkg + '"\nversion = "1.0.0"\n\n' +
      'java { toolchain { languageVersion = JavaLanguageVersion.of(' + javaVersion + ') } }\n' +
      'minecraft { mappings channel: "official", version: "' + version + '" }\n' +
      'dependencies { minecraft "net.minecraftforge:forge:' + version + '-' + loaderVersion + '" }\n';
    entrypoint = 'package ' + pkg + ';\n\nimport net.minecraftforge.fml.common.Mod;\n\n@Mod("' + modId + '")\npublic final class ModEntrypoint {\n    public ModEntrypoint() {}\n}\n';
  } else if (configured && loader === "neoforge") {
    build = 'plugins { id "net.neoforged.moddev" version "' + pluginVersion + '" }\n\n' +
      'group = "' + pkg + '"\nversion = "1.0.0"\n\n' +
      'java { toolchain { languageVersion = JavaLanguageVersion.of(' + javaVersion + ') } }\n' +
      'neoForge { version = "' + version + '-' + loaderVersion + '" }\n';
    entrypoint = 'package ' + pkg + ';\n\nimport net.neoforged.fml.common.Mod;\n\n@Mod("' + modId + '")\npublic final class ModEntrypoint {\n    public ModEntrypoint() {}\n}\n';
  } else if (configured && loader === "fabric") {
    const mappingsVersion = String(settings.mappingsVersion || "").trim();
    const fabricApiVersion = String(settings.fabricApiVersion || "").trim();
    if (!mappingsVersion) throw new Error("Voor Fabric moet settings.mappingsVersion exact zijn ingesteld (Yarn-versie).");
    build = 'plugins { id "fabric-loom" version "' + pluginVersion + '" }\n\n' +
      'group = "' + pkg + '"\nversion = "1.0.0"\n\n' +
      'base { archivesName = "' + modId + '" }\n' +
      'dependencies { minecraft "com.mojang:minecraft:' + version + '"; mappings "net.fabricmc:yarn:' + mappingsVersion + ':v2"; modImplementation "net.fabricmc:fabric-loader:' + loaderVersion + '"' +
      (fabricApiVersion ? '; modImplementation "net.fabricmc.fabric-api:fabric-api:' + fabricApiVersion + '"' : '') + ' }\n' +
      'java { toolchain { languageVersion = JavaLanguageVersion.of(' + javaVersion + ') }; withSourcesJar() }\n';
    entrypoint = 'package ' + pkg + ';\n\nimport net.fabricmc.api.ModInitializer;\n\npublic final class ModEntrypoint implements ModInitializer {\n    @Override public void onInitialize() {}\n}\n';
  } else {
    build = 'plugins { id "java" }\n\ngroup = "' + pkg + '"\nversion = "1.0.0"\n\njava { toolchain { languageVersion = JavaLanguageVersion.of(17) } }\n\n// Starter scaffold only: exact loader plugin/dependency versions are not configured.\n// Set settings.loaderPluginVersion and settings.loaderVersion; Fabric also needs settings.mappingsVersion.\n';
    entrypoint = 'package ' + pkg + ';\n\n/** Configure exact loader versions to generate a loader-specific entrypoint. */\npublic final class ModEntrypoint {\n    private ModEntrypoint() {}\n}\n';
  }
  const properties = "org.gradle.jvmargs=-Xmx2G\norg.gradle.daemon=false\nminecraft_version=" + version + "\nmod_id=" + modId + "\nmod_version=1.0.0\n";
  const entrypoint = 'package ' + pkg + ';\n\n/**\n * Starter entrypoint. Loader-specific initialization must be added\n * after selecting the exact loader/API versions for this Minecraft release.\n */\npublic final class ModEntrypoint {\n    private ModEntrypoint() {}\n}\n';
  return [
    { path: "settings.gradle", content: 'rootProject.name = "' + modId + '"\n' },
    { path: "build.gradle", content: build },
    { path: "gradle.properties", content: properties },
    { path: "src/main/java/" + pkg.replace(/\./g, "/") + "/ModEntrypoint.java", content: entrypoint },
    { path: metadataPath, content: metadata },
    { path: "README.md", content: "# " + name + "\n\nStarter scaffold for Minecraft " + version + " (" + loader + ").\n\n**Important:** this is a source scaffold, not yet a loader-ready playable mod. Configure the matching " + loader + " Gradle plugin, dependencies and entrypoint API before building. The separately maintained NEX/main mod is not generated or replaced by this project.\n" }
  ];
}

export function createBedrockStarterFiles(project) {
  const name = safeName(project.name);
  const description = String(project.description || "A Minecraft Bedrock add-on created with AI Mod Factory.").slice(0, 250);
  const version = /^\d+\.\d+(?:\.\d+)?$/.test(String(project.minecraftVersion || "")) ? project.minecraftVersion : "latest";
  const behaviorHeader = randomUUID();
  const behaviorModule = randomUUID();
  const resourceHeader = randomUUID();
  const resourceModule = randomUUID();
  const behaviorManifest = {
    format_version: 2,
    header: { name: name + " Behavior", description, uuid: behaviorHeader, version: [1, 0, 0], min_engine_version: [1, 20, 0] },
    modules: [{ type: "data", uuid: behaviorModule, version: [1, 0, 0] }]
  };
  const resourceManifest = {
    format_version: 2,
    header: { name: name + " Resources", description, uuid: resourceHeader, version: [1, 0, 0], min_engine_version: [1, 20, 0], dependencies: [{ uuid: behaviorHeader, version: [1, 0, 0] }] },
    modules: [{ type: "resources", uuid: resourceModule, version: [1, 0, 0] }]
  };
  return [
    { path: "behavior_pack/manifest.json", content: json(behaviorManifest) },
    { path: "resource_pack/manifest.json", content: json(resourceManifest) },
    { path: "behavior_pack/README.md", content: "# " + name + " — Behavior Pack\n\nAdd gameplay data, entities, recipes and functions in this pack.\n\nTarget version setting: " + version + ". Confirm the exact Bedrock version and API support before publishing.\n" },
    { path: "resource_pack/README.md", content: "# " + name + " — Resource Pack\n\nAdd textures, models, sounds and UI resources in this pack.\n\nTarget version setting: " + version + ".\n" },
    { path: "behavior_pack/functions/tick.json", content: json({ values: [] }) },
    { path: "resource_pack/texts/languages.json", content: json(["en_US"]) },
    { path: "resource_pack/texts/en_US.lang", content: "pack.name=" + name + "\npack.description=" + description.replace(/[\r\n]/g, " ") + "\n" }
  ];
}
