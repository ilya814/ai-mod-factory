const text = value => typeof value === "string" ? value : "";
const add = (issues, severity, code, message, path) => issues.push({ severity, code, message, ...(path ? { path } : {}) });
const uuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));
const version3 = value => Array.isArray(value) && value.length === 3 && value.every(n => Number.isInteger(n) && n >= 0);

export function validateBedrockProject(project = {}, files = []) {
  const issues = [];
  const paths = new Set(files.map(f => f.path));
  const contents = new Map(files.map(f => [f.path, text(f.content)]));
  if (project.loader && project.loader !== "bedrock") add(issues, "error", "BEDROCK_LOADER_MISMATCH", "Bedrock projects use the Bedrock pack and Script API pipeline.");
  if (!/^\d+\.\d+(?:\.\d+)?$/.test(String(project.minecraftVersion || ""))) add(issues, "warning", "MC_VERSION_UNPINNED", "Set an exact Bedrock version before publishing.");
  const manifests = [...paths].filter(p => p === "manifest.json" || p.endsWith("/manifest.json"));
  if (!manifests.length) add(issues, files.length ? "error" : "warning", "PACK_MANIFEST_MISSING", "A Behavior Pack or Resource Pack needs a manifest.json.", "manifest.json");

  const manifestRecords = [];
  const seenUuids = new Map();
  const registerUuid = (value, path, label) => {
    if (!uuid(value)) {
      add(issues, "error", "MANIFEST_UUID_INVALID", label + " needs a valid UUID.", path);
      return;
    }
    const normalized = value.toLowerCase();
    if (seenUuids.has(normalized)) {
      add(issues, "error", "MANIFEST_UUID_DUPLICATE", label + " reuses a UUID already declared in " + seenUuids.get(normalized) + ".", path);
    } else seenUuids.set(normalized, path);
  };

  for (const [path, value] of contents) {
    if (path.startsWith("/") || path.split("/").includes("..")) add(issues, "error", "UNSAFE_FILE_PATH", "File path escapes the project root.", path);
    if (!path.toLowerCase().endsWith(".json")) continue;
    let parsed;
    try { parsed = JSON.parse(value); }
    catch { add(issues, "error", "INVALID_JSON", "JSON file cannot be parsed.", path); continue; }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      add(issues, "error", "JSON_ROOT_INVALID", "JSON document root must be an object.", path);
      continue;
    }
    if (path !== "manifest.json" && !path.endsWith("/manifest.json")) continue;
    if (!uuid(parsed.header?.uuid)) add(issues, "error", "MANIFEST_HEADER_UUID", "Manifest header needs a valid UUID.", path);
    else registerUuid(parsed.header.uuid, path, "Manifest header");
    if (!version3(parsed.header?.version)) add(issues, "error", "MANIFEST_HEADER_VERSION", "Manifest header version must be [major, minor, patch].", path);
    if (parsed.header?.min_engine_version !== undefined && !version3(parsed.header.min_engine_version)) add(issues, "error", "MANIFEST_ENGINE_VERSION", "Manifest minimum engine version must be [major, minor, patch].", path);
    if (!Array.isArray(parsed.modules) || parsed.modules.length === 0) add(issues, "error", "MANIFEST_MODULES", "Manifest must declare at least one module.", path);
    const moduleTypes = new Set();
    for (const [i, module] of (Array.isArray(parsed.modules) ? parsed.modules : []).entries()) {
      if (!uuid(module.uuid)) add(issues, "error", "MANIFEST_MODULE_UUID", "Module " + (i + 1) + " needs a valid UUID.", path);
      else registerUuid(module.uuid, path, "Module " + (i + 1));
      if (!version3(module.version)) add(issues, "error", "MANIFEST_MODULE_VERSION", "Module " + (i + 1) + " needs a three-part version.", path);
      if (module.type) moduleTypes.add(module.type);
      if (module.type === "script") {
        if (!module.entry) add(issues, "error", "SCRIPT_ENTRY_MISSING", "Script module must declare an entry file.", path);
        else {
          const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "";
          const entryPath = folder + String(module.entry).replace(/^\.\//, "");
          if (module.entry.startsWith("/") || entryPath.split("/").includes("..") || !paths.has(entryPath)) {
            add(issues, "error", "SCRIPT_ENTRY_NOT_FOUND", "Script module entry file is missing or unsafe.", path);
          }
        }
      }
    }
    if (Array.isArray(parsed.dependencies)) {
      add(issues, "warning", "MANIFEST_DEPENDENCY_LOCATION", "Pack dependencies should be declared in header.dependencies for standard pack linking.", path);
    }
    const dependencies = Array.isArray(parsed.header?.dependencies) ? parsed.header.dependencies : [];
    manifestRecords.push({ path, headerUuid: parsed.header?.uuid, dependencies, moduleTypes });
  }

  for (const record of manifestRecords) {
    for (const dependency of record.dependencies) {
      if (!uuid(dependency.uuid) || !version3(dependency.version)) {
        add(issues, "error", "MANIFEST_DEPENDENCY_INVALID", "Pack dependency must contain a valid UUID and three-part version.", record.path);
        continue;
      }
      const target = manifestRecords.find(other => other.headerUuid?.toLowerCase() === dependency.uuid.toLowerCase());
      if (!target) add(issues, "error", "MANIFEST_DEPENDENCY_UNRESOLVED", "Pack dependency does not match a manifest in this project.", record.path);
      else if (target.path === record.path) add(issues, "error", "MANIFEST_DEPENDENCY_SELF", "A pack cannot depend on its own header UUID.", record.path);
      else if (JSON.stringify(dependency.version) !== JSON.stringify(JSON.parse(contents.get(target.path)).header.version)) {
        add(issues, "error", "MANIFEST_DEPENDENCY_VERSION_MISMATCH", "Pack dependency version does not match the referenced pack header version.", record.path);
      }
    }
  }

  if (manifestRecords.length > 2) add(issues, "warning", "MULTIPLE_PACK_MANIFESTS", "More than two pack manifests found; verify the project layout.");
  const scriptFiles = [...paths].filter(p => /\.(js|ts)$/.test(p));
  return {
    platform: "bedrock", valid: !issues.some(x => x.severity === "error"), issues,
    checks: [
      { name: "Pack manifest", status: manifests.length ? "passed" : files.length ? "failed" : "not_run" },
      { name: "UUID uniqueness", status: issues.some(x => x.code === "MANIFEST_UUID_INVALID" || x.code === "MANIFEST_UUID_DUPLICATE") ? "failed" : manifests.length ? "passed" : "not_run" },
      { name: "Pack dependencies", status: issues.some(x => x.code.startsWith("MANIFEST_DEPENDENCY_")) ? "failed" : "passed" },
      { name: "JSON validation", status: issues.some(x => x.code === "INVALID_JSON" || x.code === "JSON_ROOT_INVALID") ? "failed" : files.some(f => f.path.toLowerCase().endsWith(".json")) ? "passed" : "not_run" },
      { name: "TypeScript compilation", status: scriptFiles.some(p => p.endsWith(".ts")) ? "not_run" : "not_applicable", reason: "TypeScript compilation is performed by the isolated pack runner." },
      { name: "Pack import", status: "not_run", reason: "A Bedrock runtime is not configured." },
      { name: "Gameplay", status: "not_run", reason: "A supported Bedrock client/server runtime is required." }
    ]
  };
}
