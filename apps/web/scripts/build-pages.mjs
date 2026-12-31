import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import manifest from "../app/manifest.ts";
import { checkStarterContent, loadShippedWasmRunner } from "./content-check.mjs";

const web = fileURLToPath(new URL("../", import.meta.url));
const output = path.join(web, "out");
const readPublic = (name) => readFile(path.join(web, "public", name));
const revision = createHash("sha256");
async function emit(name, bytes) {
  const target = path.join(output, name);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes);
  revision.update(name).update(bytes);
}

// Only the client entry and approved runtime assets belong on Pages. Do not
// include worker bindings, server output, source maps, or the legacy tree.
await build({
  configFile: false,
  root: path.join(web, "github-pages"),
  base: "./",
  publicDir: false,
  build: { outDir: output, emptyOutDir: true },
});
// Vite includes the fingerprinted JS and CSS filenames in the HTML.
revision.update(await readFile(path.join(output, "index.html")));

const app = manifest();
app.scope = app.start_url = "./";
for (const icon of app.icons) icon.src = "." + icon.src;
await emit("manifest.webmanifest", JSON.stringify(app, null, 2));
await emit(".nojekyll", "");
for (const name of [
  "favicon.png", "icon-192.png", "icon-512.png", "apple-touch-icon.png",
  "og-855d5c63.png", "NOTICE.txt", "wasm/trainyard_core.js",
]) {
  await emit(name, await readPublic(name));
}

const pack = "packs/starter/";
const metadata = await readPublic(pack + "manifest.json");
for (const entry of JSON.parse(metadata).files) {
  if (entry.license?.status !== "cleared" ||
      !/^(catalog|(?:collections|puzzles|solutions)\/[\w.-]+)\.json$/.test(entry.path)) {
    throw new Error("Unexpected starter file: " + entry.path);
  }
  const bytes = await readPublic(pack + entry.path);
  const hash = "sha256:" + createHash("sha256").update(bytes).digest("hex");
  if (hash !== entry.sha256) throw new Error("Hash mismatch: " + entry.path);
  await emit(pack + entry.path, bytes);
}
await emit(pack + "manifest.json", metadata);

// Check the original binary too, since developers can download it from source.
const binary = "wasm/trainyard_core_bg.wasm";
const wasm = await readPublic(binary);
if (wasm.includes("/Users/") || wasm.includes("/home/")) {
  throw new Error("Rebuild the WASM core with --remap-path-prefix before publishing");
}
await emit(binary, wasm);
const runSolution = await loadShippedWasmRunner({
  modulePath: path.join(output, "wasm/trainyard_core.js"),
  binaryPath: path.join(output, binary),
});
const report = await checkStarterContent({ runSolution });
if (!report.ok) throw new Error(report.failures.join("\n"));
// A changed site installs a fresh offline cache even when sw.js was unedited.
const worker = await readPublic("sw.js");
const version = revision.update(worker).digest("hex").slice(0, 16);
await writeFile(path.join(output, "sw.js"), `self.PAGES_BUILD = "${version}";\n${worker}`);
console.log(`Pages build verified: ${report.results.length} reference solutions solved.`);
