import assert from "node:assert/strict";
import test from "node:test";

import {
  ACTIVE_CONTENT_KEY,
  COMPLETED_PUZZLE_PREFIX,
  DRAFT_STORAGE_PREFIX,
  LEGACY_ACTIVE_PUZZLE_KEY,
  LEGACY_FIRST_DELIVERY_KEY,
  clearSavedGameplayProgress,
  loadCompletedPuzzleKeys,
  puzzleCompletionKey,
} from "../app/progress.ts";

class MemoryStorage {
  #values = new Map();

  get length() {
    return this.#values.size;
  }

  key(index) {
    return [...this.#values.keys()][index] ?? null;
  }

  getItem(key) {
    return this.#values.get(key) ?? null;
  }

  setItem(key, value) {
    this.#values.set(key, value);
  }

  removeItem(key) {
    this.#values.delete(key);
  }
}

test("clears saved gameplay while retaining preferences and other data", () => {
  const storage = new MemoryStorage();
  storage.setItem(ACTIVE_CONTENT_KEY, "starter:last-yard");
  storage.setItem(LEGACY_ACTIVE_PUZZLE_KEY, "starter:old-yard");
  storage.setItem(LEGACY_FIRST_DELIVERY_KEY, "old combined draft");
  storage.setItem(`${DRAFT_STORAGE_PREFIX}starter:one:hash-a`, "draft one");
  storage.setItem(`${DRAFT_STORAGE_PREFIX}local:two:hash-b`, "draft two");
  const completedKey = puzzleCompletionKey(
    "starter:one",
    `sha256:${"a".repeat(64)}`,
  );
  storage.setItem(completedKey, "1");
  storage.setItem(
    "opentrainyard:preferences:v1",
    JSON.stringify({ speed: 3 }),
  );
  storage.setItem("another-app:data", "untouched");

  assert.equal(clearSavedGameplayProgress(storage), 6);
  assert.equal(storage.getItem(ACTIVE_CONTENT_KEY), null);
  assert.equal(storage.getItem(LEGACY_ACTIVE_PUZZLE_KEY), null);
  assert.equal(storage.getItem(LEGACY_FIRST_DELIVERY_KEY), null);
  assert.equal(
    storage.getItem(`${DRAFT_STORAGE_PREFIX}starter:one:hash-a`),
    null,
  );
  assert.equal(
    storage.getItem(`${DRAFT_STORAGE_PREFIX}local:two:hash-b`),
    null,
  );
  assert.equal(storage.getItem(completedKey), null);
  assert.equal(
    storage.getItem("opentrainyard:preferences:v1"),
    JSON.stringify({ speed: 3 }),
  );
  assert.equal(storage.getItem("another-app:data"), "untouched");
});

test("completion keys are exact to a puzzle content revision", () => {
  const storage = new MemoryStorage();
  const first = puzzleCompletionKey(
    "starter:yard",
    `sha256:${"1".repeat(64)}`,
  );
  const revised = puzzleCompletionKey(
    "starter:yard",
    `sha256:${"2".repeat(64)}`,
  );
  storage.setItem(first, "1");
  storage.setItem(revised, "1");
  storage.setItem(`${COMPLETED_PUZZLE_PREFIX.slice(0, -1)}-other`, "keep");

  assert.notEqual(first, revised);
  assert.deepEqual(loadCompletedPuzzleKeys(storage), new Set([first, revised]));
});

test("takes a key snapshot before removal so adjacent drafts are not skipped", () => {
  const storage = new MemoryStorage();
  for (let index = 0; index < 8; index += 1) {
    storage.setItem(`${DRAFT_STORAGE_PREFIX}${index}`, `${index}`);
  }

  assert.equal(clearSavedGameplayProgress(storage), 8);
  assert.equal(storage.length, 0);
});

test("surfaces storage API failures so the confirmation UI can report them", () => {
  const unavailableStorage = {
    length: 1,
    key() {
      throw new DOMException("Storage unavailable.", "SecurityError");
    },
    removeItem() {
      throw new Error("must not be reached");
    },
  };

  assert.throws(
    () => clearSavedGameplayProgress(unavailableStorage),
    /Storage unavailable/,
  );
});
