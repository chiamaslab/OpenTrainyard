import assert from "node:assert/strict";
import test from "node:test";

import { goalProgress } from "../app/goalProgress.ts";

test("tracks every missing goal color without imposing an arrival order", () => {
  const required = ["yellow", "red", "blue"];

  assert.deepEqual(goalProgress(required, []).remaining, required);
  assert.deepEqual(
    goalProgress(required, ["yellow"]).remaining,
    ["red", "blue"],
  );
  assert.deepEqual(
    goalProgress(required, ["yellow", "red"]).remaining,
    ["blue"],
  );

  const complete = goalProgress(required, ["yellow", "red", "blue"]);
  assert.equal(complete.complete, true);
  assert.deepEqual(complete.received, [true, true, true]);
});

test("keeps unordered and duplicate goal requirements accurate", () => {
  const outOfOrder = goalProgress(
    ["yellow", "red", "blue"],
    ["red"],
  );
  assert.deepEqual(outOfOrder.remaining, ["yellow", "blue"]);
  assert.deepEqual(outOfOrder.received, [false, true, false]);

  const repeated = goalProgress(
    ["blue", "blue", "yellow"],
    ["blue"],
  );
  assert.deepEqual(repeated.received, [true, false, false]);

  const repeatedAgain = goalProgress(
    ["blue", "blue", "yellow"],
    ["blue", "blue"],
  );
  assert.deepEqual(repeatedAgain.remaining, ["yellow"]);
});
