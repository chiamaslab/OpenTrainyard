import assert from "node:assert/strict";
import test from "node:test";

import { switchChangeDelayMs } from "../app/replayTiming.ts";

test("switch visuals change after the train leaves the tile", () => {
  assert.equal(switchChangeDelayMs(3, 700), 2_100);
  assert.equal(switchChangeDelayMs(1, 700), 700);
  assert.equal(switchChangeDelayMs(0, 700), 0);
  assert.equal(switchChangeDelayMs(-1, 700), 0);
});
