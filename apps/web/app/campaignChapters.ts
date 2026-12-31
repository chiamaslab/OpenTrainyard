import type { Puzzle } from "./engine";

export const STARTER_CHAPTER_LABELS = {
  "chapter-trackwork": "Trackwork",
  "chapter-dispatch": "Dispatch",
  "chapter-confluence": "Confluence",
  "chapter-colour-works": "Colour Works",
  "chapter-paint-shops": "Paint Shops",
  "chapter-scissor-yard": "Scissor Yard",
} as const;

export type StarterChapterTag = keyof typeof STARTER_CHAPTER_LABELS;

export type StarterChapterGroup = {
  tag: StarterChapterTag | null;
  label: string | null;
  chapterNumber: number | null;
  startIndex: number;
  puzzles: Puzzle[];
};

function chapterTag(puzzle: Puzzle): StarterChapterTag | null {
  const tags = (puzzle.tags ?? []).filter((tag) =>
    tag.startsWith("chapter-"),
  );
  if (tags.length !== 1) return null;
  const [tag] = tags;
  return tag in STARTER_CHAPTER_LABELS
    ? (tag as StarterChapterTag)
    : null;
}

export function groupStarterCampaignPuzzles(
  puzzles: Puzzle[],
): StarterChapterGroup[] {
  const groups: StarterChapterGroup[] = [];
  let chapterNumber = 0;

  puzzles.forEach((puzzle, index) => {
    const tag = chapterTag(puzzle);
    const previous = groups.at(-1);
    if (previous?.tag === tag) {
      previous.puzzles.push(puzzle);
      return;
    }

    if (tag) chapterNumber += 1;
    groups.push({
      tag,
      label: tag ? STARTER_CHAPTER_LABELS[tag] : null,
      chapterNumber: tag ? chapterNumber : null,
      startIndex: index,
      puzzles: [puzzle],
    });
  });

  return groups;
}
