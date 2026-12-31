import assert from "node:assert/strict";
import test from "node:test";

import {
  DEV_NEXT_DOUBLE_TAP_MS,
  DEV_NEXT_HOLD_MS,
  isLocalDevelopmentHost,
  isRapidSecondTap,
} from "../app/navigation.ts";

test("development next bypass recognizes local play hosts", () => {
  assert.equal(isLocalDevelopmentHost("localhost", "3000"), true);
  assert.equal(isLocalDevelopmentHost("example.local", ""), true);
  assert.equal(isLocalDevelopmentHost("chiamaslab.github.io", ""), false);
  assert.equal(isLocalDevelopmentHost("example.org", ""), false);
  assert.equal(DEV_NEXT_HOLD_MS, 500);
});

test("only a rapid second tap activates the development bypass", () => {
  assert.equal(isRapidSecondTap(1_000, 1_000 + DEV_NEXT_DOUBLE_TAP_MS), true);
  assert.equal(
    isRapidSecondTap(1_000, 1_001 + DEV_NEXT_DOUBLE_TAP_MS),
    false,
  );
  assert.equal(isRapidSecondTap(0, 10), false);
});
