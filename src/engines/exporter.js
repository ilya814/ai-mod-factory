import JSZip from "jszip";
import { isSafeProjectPath } from "../core/project-path.js";
import { validateBedrockProject } from "./bedrock.js";

const safeName = value => String(value || "minecraft-pack").normalize("NFKD")
  .replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64) || "minecraft-pack";

export async function exportProject(project, files, format = "source") {
  if (!Array.isArray(files) || files.length === 0) throw Object.assign(new Error("Project contains no files."), { status: 422 });
  if (files.some(file => !isSafeProjectPath(file.path))) throw Object.assign(new Error("Project contains an unsafe file path."), { status: 422 });
  if (format === "source") {
    const zip = new JSZip();
    for (const file of files) zip.file(file.path, file.content);
    return { buffer: await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }), filename: `${safeName(project.name)}-source.zip` };
  }
  if (project.platform !== "bedrock" || format !== "pack") {
    throw Object.assign(new Error("Pack export is only available for Bedrock projects."), { status: 400 });
  }
  const report = validateBedrockProject(project, files);
  if (!report.valid) throw Object.assign(new Error("Bedrock validation failed; fix manifest and JSON errors before exporting."), { status: 422, report });
  const manifests = files.filter(file => file.path === "manifest.json" || file.path.endsWith("/manifest.json"));
  if (!manifests.length || manifests.length > 2) throw Object.assign(new Error("A Bedrock export needs one or two valid pack manifests."), { status: 422 });
  const packs = [];
  for (const manifestFile of manifests) {
    const folder = manifestFile.path.includes("/") ? manifestFile.path.slice(0, manifestFile.path.lastIndexOf("/") + 1) : "";
    const manifest = JSON.parse(manifestFile.content);
    const pack = new JSZip();
    const otherPackFolders = manifests
      .filter(item => item.path !== manifestFile.path)
      .map(item => item.path.includes("/") ? item.path.slice(0, item.path.lastIndexOf("/") + 1) : "");
    for (const file of files) {
      const inPack = folder
        ? file.path.startsWith(folder)
        : !otherPackFolders.some(other => other && file.path.startsWith(other));
      if (inPack) {
        const relative = folder ? file.path.slice(folder.length) : file.path;
        if (relative) pack.file(relative, file.content);
      }
    }
    const name = safeName(manifest.header?.name || (folder.includes("resource") ? "resource-pack" : "behavior-pack"));
    packs.push({ name, buffer: await pack.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }) });
  }
  if (packs.length === 1) return { buffer: packs[0].buffer, filename: `${packs[0].name}.mcpack` };
  const addon = new JSZip();
  for (const pack of packs) addon.file(`${pack.name}.mcpack`, pack.buffer);
  return { buffer: await addon.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }), filename: `${safeName(project.name)}.mcaddon` };
}
