import assert from "node:assert/strict";
import test from "node:test";

import {
  safelyReleasePointerCapture,
  safelySetPointerCapture,
} from "../app/pointerCapture.ts";

test("pointer capture failures never abort a touch gesture", () => {
  const inactivePointer = {
    setPointerCapture() {
      throw new DOMException("The pointer is inactive.", "NotFoundError");
    },
    hasPointerCapture() {
      throw new DOMException("The pointer is inactive.", "NotFoundError");
    },
    releasePointerCapture() {
      throw new Error("release must not escape");
    },
  };

  assert.equal(safelySetPointerCapture(inactivePointer, 7), false);
  assert.equal(safelyReleasePointerCapture(inactivePointer, 7), false);
});

test("active pointer capture is still set and released normally", () => {
  let captured = false;
  const activePointer = {
    setPointerCapture() {
      captured = true;
    },
    hasPointerCapture() {
      return captured;
    },
    releasePointerCapture() {
      captured = false;
    },
  };

  assert.equal(safelySetPointerCapture(activePointer, 3), true);
  assert.equal(captured, true);
  assert.equal(safelyReleasePointerCapture(activePointer, 3), true);
  assert.equal(captured, false);
  assert.equal(safelyReleasePointerCapture(activePointer, 3), false);
});
