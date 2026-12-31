import { access, cp, mkdir, readFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const source = path.resolve(scriptDir, "../../../packs/starter");
const destination = path.resolve(scriptDir, "../public/packs/starter");
const generatedCatalog = path.resolve(
  scriptDir,
  "../app/generated/starter-catalog.json",
);

let monorepoSourceAvailable = true;
try {
  await access(source);
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
  monorepoSourceAvailable = false;
}

if (monorepoSourceAvailable) {
  await mkdir(path.dirname(destination), { recursive: true });
  await rm(destination, { recursive: true, force: true });
  const manifest = JSON.parse(
    await readFile(path.join(source, "manifest.json"), "utf8"),
  );
  const runtimePaths = [
    "manifest.json",
    ...manifest.files.map(({ path: relativePath }) => relativePath),
  ];
  for (const relativePath of runtimePaths) {
    if (
      path.isAbsolute(relativePath) ||
      relativePath.split("/").includes("..")
    ) {
      throw new Error(`Unsafe starter-pack path: ${relativePath}`);
    }
    const target = path.join(destination, relativePath);
    await mkdir(path.dirname(target), { recursive: true });
    await cp(path.join(source, relativePath), target);
  }
  await mkdir(path.dirname(generatedCatalog), { recursive: true });
  await cp(path.join(source, "catalog.json"), generatedCatalog);
} else {
  try {
    await access(destination);
  } catch {
    throw new Error(
      "Starter content is unavailable. Build from the monorepo or keep public/packs/starter in this standalone app checkout.",
    );
  }
  await mkdir(path.dirname(generatedCatalog), { recursive: true });
  await cp(path.join(destination, "catalog.json"), generatedCatalog);
}
