const text = value => typeof value === "string" ? value : "";
const add = (issues, severity, code, message, path) => issues.push({ severity, code, message, ...(path ? { path } : {}) });
const uuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));

export function validateBedrockProject(project = {}, files = []) {
  const issues = [];
  const paths = new Set(files.map(f => f.path));
  const contents = new Map(files.map(f => [f.path, text(f.content)]));
  if (project.loader && project.loader !== "bedrock") add(issues, "error", "BEDROCK_LOADER_MISMATCH", "Bedrock projects use the Bedrock pack and Script API pipeline.");
  if (!/^\d+\.\d+(?:\.\d+)?$/.test(String(project.minecraftVersion || ""))) add(issues, "warning", "MC_VERSION_UNPINNED", "Set an exact Bedrock version before publishing.");
  const manifests = [...paths].filter(p => p === "manifest.json" || p.endsWith("/manifest.json"));
  if (!manifests.length) add(issues, files.length ? "error" : "warning", "PACK_MANIFEST_MISSING", "A Behavior Pack or Resource Pack needs a manifest.json.", "manifest.json");
  let manifestCount = 0;
  for (const [path, value] of contents) {
    if (path.startsWith("/") || path.split("/").includes("..")) add(issues, "error", "UNSAFE_FILE_PATH", "File path escapes the project root.", path);
    if (path.toLowerCase().endsWith(".json")) {
      let parsed;
      try { parsed = JSON.parse(value); }
      catch { add(issues, "error", "INVALID_JSON", "JSON file cannot be parsed.", path); continue; }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        add(issues, "error", "JSON_ROOT_INVALID", "JSON document root must be an object.", path);
        continue;
      }
      if (path === "manifest.json" || path.endsWith("/manifest.json")) {
        manifestCount++;
        if (!uuid(parsed.header?.uuid)) add(issues, "error", "MANIFEST_HEADER_UUID", "Manifest header needs a valid UUID.", path);
        if (!Array.isArray(parsed.header?.version) || parsed.header.version.length !== 3 || parsed.header.version.some(n => !Number.isInteger(n) || n < 0)) add(issues, "error", "MANIFEST_HEADER_VERSION", "Manifest header version must be [major, minor, patch].", path);
        if (!Array.isArray(parsed.modules) || parsed.modules.length === 0) add(issues, "error", "MANIFEST_MODULES", "Manifest must declare at least one module.", path);
        for (const [i, module] of (Array.isArray(parsed.modules) ? parsed.modules : []).entries()) {
          if (!uuid(module.uuid)) add(issues, "error", "MANIFEST_MODULE_UUID", `Module ${i + 1} needs a valid UUID.`, path);
          if (!Array.isArray(module.version) || module.version.length !== 3) add(issues, "error", "MANIFEST_MODULE_VERSION", `Module ${i + 1} needs a three-part version.`, path);
          if (module.type === "script" && !module.entry) add(issues, "warning", "SCRIPT_ENTRY_MISSING", "Script module should declare an entry file.", path);
          if (module.type === "script" && module.entry) {
            const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "";
            const entryPath = folder + String(module.entry).replace(/^\.\//, "");
            if (module.entry.startsWith("/") || entryPath.split("/").includes("..") || !paths.has(entryPath)) {
              add(issues, "error", "SCRIPT_ENTRY_NOT_FOUND", "Script module entry file is missing or unsafe.", path);
            }
          }
        }
      }
    }
  }
  if (manifestCount > 2) add(issues, "warning", "MULTIPLE_PACK_MANIFESTS", "More than two pack manifests found; verify the project layout.");
  const scriptFiles = [...paths].filter(p => /\.(js|ts)$/.test(p));
  for (const script of scriptFiles) {
    const source = contents.get(script) || "";
    if (/\bimport\s+.*from\s+["']@minecraft\/server["']/.test(source) && !source.includes("@minecraft/server")) add(issues, "error", "SCRIPT_API_IMPORT", "Unrecognized Script API import.", script);
  }
  return {
    platform: "bedrock", valid: !issues.some(x => x.severity === "error"), issues,
    checks: [
      { name: "Pack manifest", status: manifests.length ? "passed" : files.length ? "failed" : "not_run" },
      { name: "JSON validation", status: issues.some(x => x.code === "INVALID_JSON") ? "failed" : files.some(f => f.path.toLowerCase().endsWith(".json")) ? "passed" : "not_run" },
      { name: "TypeScript compilation", status: scriptFiles.some(p => p.endsWith(".ts")) ? "not_run" : "not_applicable", reason: "TypeScript compilation is performed by the isolated pack runner." },
      { name: "Pack import", status: "not_run", reason: "A Bedrock runtime is not configured." },
      { name: "Gameplay", status: "not_run", reason: "A supported Bedrock client/server runtime is required." }
    ]
  };
}
