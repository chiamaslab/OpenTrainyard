import assert from "node:assert/strict";
import test from "node:test";

import {
  STARTER_CHAPTER_LABELS,
  groupStarterCampaignPuzzles,
} from "../app/campaignChapters.ts";

function puzzle(id, tags) {
  return { id, tags };
}

test("groups only consecutive starter puzzles with one recognized chapter tag", () => {
  const groups = groupStarterCampaignPuzzles([
    puzzle("one", ["starter", "chapter-trackwork"]),
    puzzle("two", ["starter", "chapter-trackwork"]),
    puzzle("three", ["starter", "chapter-dispatch"]),
    puzzle("four", ["starter", "chapter-trackwork"]),
  ]);

  assert.deepEqual(
    groups.map(({ tag, label, chapterNumber, startIndex, puzzles }) => ({
      tag,
      label,
      chapterNumber,
      startIndex,
      puzzleIds: puzzles.map(({ id }) => id),
    })),
    [
      {
        tag: "chapter-trackwork",
        label: "Trackwork",
        chapterNumber: 1,
        startIndex: 0,
        puzzleIds: ["one", "two"],
      },
      {
        tag: "chapter-dispatch",
        label: "Dispatch",
        chapterNumber: 2,
        startIndex: 2,
        puzzleIds: ["three"],
      },
      {
        tag: "chapter-trackwork",
        label: "Trackwork",
        chapterNumber: 3,
        startIndex: 3,
        puzzleIds: ["four"],
      },
    ],
  );
});

test("keeps ambiguous or unknown chapter metadata out of named chapters", () => {
  const groups = groupStarterCampaignPuzzles([
    puzzle("untagged", ["starter"]),
    puzzle("ambiguous", [
      "starter",
      "chapter-trackwork",
      "chapter-dispatch",
    ]),
    puzzle("unknown", ["starter", "chapter-roundhouse"]),
  ]);

  assert.equal(groups.length, 1);
  assert.equal(groups[0].tag, null);
  assert.equal(groups[0].chapterNumber, null);
  assert.deepEqual(
    groups[0].puzzles.map(({ id }) => id),
    ["untagged", "ambiguous", "unknown"],
  );
  assert.deepEqual(Object.values(STARTER_CHAPTER_LABELS), [
    "Trackwork",
    "Dispatch",
    "Confluence",
    "Colour Works",
    "Paint Shops",
    "Scissor Yard",
  ]);
});
