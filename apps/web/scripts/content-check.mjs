import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { buildStarterPackFromSources } from "./build-starter-pack.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDir, "../../..");
const defaultCsvPath = path.join(repositoryRoot, "packs/starter/puzzles.csv");
const defaultWasmModulePath = path.join(
  repositoryRoot,
  "apps/web/public/wasm/trainyard_core.js",
);
const defaultWasmBinaryPath = path.join(
  repositoryRoot,
  "apps/web/public/wasm/trainyard_core_bg.wasm",
);

export async function loadShippedWasmRunner({
  modulePath = defaultWasmModulePath,
  binaryPath = defaultWasmBinaryPath,
} = {}) {
  const wasmModule = await import(pathToFileURL(modulePath).href);
  await wasmModule.default({
    module_or_path: await readFile(binaryPath),
  });
  if (typeof wasmModule.run_solution_json !== "function") {
    throw new Error("The shipped WASM core does not export run_solution_json");
  }
  return (puzzle, solution, maxTicks) =>
    JSON.parse(
      wasmModule.run_solution_json(
        JSON.stringify(puzzle),
        JSON.stringify(solution),
        maxTicks,
      ),
    );
}

export async function checkStarterContent({
  csvText,
  buildOptions,
  runSolution,
  maxTicks = 512,
} = {}) {
  const source = csvText ?? (await readFile(defaultCsvPath, "utf8"));
  const pack = await buildStarterPackFromSources(source, buildOptions);
  const runner = runSolution ?? (await loadShippedWasmRunner());
  const failures = [];
  const results = [];

  if (pack.collection.entries.length !== pack.compiled.length) {
    failures.push(
      `Collection has ${pack.collection.entries.length} entries for ${pack.compiled.length} compiled puzzles.`,
    );
  }

  for (const [index, compiled] of pack.compiled.entries()) {
    const { puzzle, solution } = compiled;
    const entry = pack.collection.entries[index];
    if (
      entry?.puzzleId !== puzzle.id ||
      entry?.puzzleHash !== puzzle.contentHash ||
      entry?.recommendedSolutionId !== solution.id ||
      entry?.recommendedSolutionHash !== solution.contentHash
    ) {
      failures.push(
        `Order ${index + 1} does not resolve to ${puzzle.id} and its reference solution.`,
      );
    }

    let result;
    try {
      result = await runner(puzzle, solution, maxTicks);
    } catch (error) {
      failures.push(
        `${index + 1}. ${puzzle.title}: WASM invocation failed: ${error.message}`,
      );
      continue;
    }

    const segmentCount = solution.tracks.reduce(
      (total, track) => total + track.segments.length,
      0,
    );
    const doubleTrackCount = solution.tracks.filter(
      (track) => track.segments.length === 2,
    ).length;
    results.push({
      order: index + 1,
      id: puzzle.id,
      title: puzzle.title,
      status: result.status,
      ticks: result.ticks,
      trackCells: solution.tracks.length,
      segmentCount,
      doubleTrackCount,
    });

    if (result.status !== "solved") {
      failures.push(
        `${index + 1}. ${puzzle.title}: ${result.status}: ${result.message}`,
      );
    }
    if (
      result.trackCount !== solution.tracks.length ||
      result.doubleTrackCount !== doubleTrackCount
    ) {
      failures.push(
        `${index + 1}. ${puzzle.title}: WASM metrics do not match the canonical solution.`,
      );
    }
  }

  return {
    ok: failures.length === 0,
    failures,
    results,
    pack,
  };
}

export function formatContentCheck(report) {
  const lines = [
    `Order: ${report.results.length} starter puzzles checked in collection order.`,
  ];
  for (const result of report.results) {
    lines.push(
      `${String(result.order).padStart(2, "0")}  ${result.title}  ${result.status}  ticks=${result.ticks} cells=${result.trackCells} segments=${result.segmentCount} doubles=${result.doubleTrackCount}`,
    );
  }
  if (report.failures.length === 0) {
    lines.push(`PASS: all ${report.results.length} reference solutions solved.`);
  } else {
    lines.push(`FAIL: ${report.failures.length} content problem(s):`);
    lines.push(...report.failures.map((failure) => `- ${failure}`));
  }
  return lines.join("\n");
}

const isCommandLine =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCommandLine) {
  try {
    const report = await checkStarterContent();
    console.log(formatContentCheck(report));
    if (!report.ok) process.exitCode = 1;
  } catch (error) {
    console.error(`FAIL: starter content could not be checked: ${error.message}`);
    process.exitCode = 1;
  }
}
