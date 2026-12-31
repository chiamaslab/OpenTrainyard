import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  checkStarterContent,
  formatContentCheck,
} from "../scripts/content-check.mjs";

test("development and production builds gate generated content through WASM", async () => {
  const packageJson = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  );

  assert.equal(
    packageJson.scripts.predev,
    "npm run assets:prepare && npm run content:check",
  );
  assert.equal(
    packageJson.scripts.prebuild,
    "npm run assets:prepare && npm run content:check",
  );
  assert.equal(packageJson.scripts["content:check"], "node scripts/content-check.mjs");
});

test("content check runs every current reference solution through shipped WASM", async () => {
  const report = await checkStarterContent();

  assert.equal(report.ok, true);
  assert.equal(report.failures.length, 0);
  assert.equal(report.results.length, 42);
  assert.deepEqual(
    report.results.map(({ order }) => order),
    Array.from({ length: 42 }, (_value, index) => index + 1),
  );
  assert.ok(report.results.every(({ status }) => status === "solved"));
  assert.match(
    formatContentCheck(report),
    /PASS: all 42 reference solutions solved\./,
  );
});

test("content check reports engine failures and exits the success path", async () => {
  const report = await checkStarterContent({
    runSolution: async (_puzzle, solution) => ({
      status: "incomplete",
      ticks: 3,
      trackCount: solution.tracks.length,
      doubleTrackCount: solution.tracks.filter(
        ({ segments }) => segments.length === 2,
      ).length,
      message: "A goal is still waiting.",
    }),
  });

  assert.equal(report.ok, false);
  assert.equal(report.failures.length, 42);
  assert.match(report.failures[0], /First Delivery: incomplete/);
  assert.match(formatContentCheck(report), /FAIL: 42 content problem\(s\):/);
});

test("content check solves an explicit sidecar without inferred ticks", async () => {
  const csv = [
    "order,slug,title,description,difficulty,tags,outlets,goals,obstacles,painters,splitters,reference_routes,created_at",
    "1,sidecar-yard,Sidecar Yard,Checks explicit reference track geometry.,beginner,starter,1:1:right:red,3:1:left:red,,,,@tracks,2026-07-30T00:00:00Z",
    "",
  ].join("\n");
  const report = await checkStarterContent({
    csvText: csv,
    buildOptions: {
      referenceTracks: {
        "sidecar-yard": [
          {
            x: 2,
            y: 1,
            segments: [["left", "right"]],
            active: 0,
          },
        ],
      },
    },
  });

  assert.equal(report.ok, true);
  assert.equal(report.results[0].status, "solved");
  assert.equal(
    Object.hasOwn(report.pack.compiled[0].solution.metrics, "ticks"),
    false,
  );
});
