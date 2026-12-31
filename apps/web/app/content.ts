import starterCatalogJson from "./generated/starter-catalog.json";
import type {
  GoalPiece,
  OutletPiece,
  PainterPiece,
  Puzzle,
  PuzzlePiece,
  Side,
  SplitterPiece,
  TrainColor,
} from "./engine";

export type PuzzleCatalog = {
  schemaVersion: 1;
  id: string;
  ruleset: "classic@1";
  collection: {
    id: string;
    title: string;
    description: string;
  };
  puzzles: Puzzle[];
};

const SIDES = new Set<Side>(["top", "right", "bottom", "left"]);
const COLORS = new Set<TrainColor>([
  "red",
  "blue",
  "yellow",
  "orange",
  "green",
  "purple",
  "brown",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isCoordinate(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 6;
}

function isSide(value: unknown): value is Side {
  return SIDES.has(value as Side);
}

function isColorList(value: unknown): value is TrainColor[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= 12 &&
    value.every((color) => COLORS.has(color as TrainColor))
  );
}

function isColor(value: unknown): value is TrainColor {
  return COLORS.has(value as TrainColor);
}

function isSegment(value: unknown): value is [Side, Side] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    isSide(value[0]) &&
    isSide(value[1]) &&
    value[0] !== value[1] &&
    [
      "left,top",
      "top,bottom",
      "top,right",
      "left,bottom",
      "left,right",
      "bottom,right",
    ].includes(value.join(","))
  );
}

function parsePiece(value: unknown, puzzleId: string): PuzzlePiece {
  if (
    !isRecord(value) ||
    !isCoordinate(value.x) ||
    !isCoordinate(value.y)
  ) {
    throw new Error(`${puzzleId} has a fixed piece with invalid coordinates.`);
  }

  if (
    value.kind === "outlet" &&
    isSide(value.direction) &&
    isColorList(value.queue)
  ) {
    return value as OutletPiece;
  }
  if (
    value.kind === "goal" &&
    Array.isArray(value.acceptedSides) &&
    value.acceptedSides.length > 0 &&
    value.acceptedSides.length <= 4 &&
    new Set(value.acceptedSides).size === value.acceptedSides.length &&
    value.acceptedSides.every(isSide) &&
    isColorList(value.required)
  ) {
    return value as GoalPiece;
  }
  if (value.kind === "rock") {
    return value as PuzzlePiece;
  }
  if (
    value.kind === "painter" &&
    isSegment(value.segment) &&
    isColor(value.color)
  ) {
    return value as PainterPiece;
  }
  if (value.kind === "splitter" && isSide(value.inputSide)) {
    return value as SplitterPiece;
  }

  throw new Error(
    `${puzzleId} contains a piece that this starter renderer does not support.`,
  );
}

function parsePuzzle(value: unknown): Puzzle {
  if (
    !isRecord(value) ||
    value.schemaVersion !== 1 ||
    value.ruleset !== "classic@1" ||
    typeof value.id !== "string" ||
    !/^starter:[a-z0-9][a-z0-9-]*$/.test(value.id) ||
    typeof value.contentHash !== "string" ||
    !/^sha256:[0-9a-f]{64}$/.test(value.contentHash) ||
    typeof value.title !== "string" ||
    value.title.length === 0 ||
    value.width !== 7 ||
    value.height !== 7 ||
    !Array.isArray(value.pieces)
  ) {
    throw new Error("The starter catalog contains an invalid puzzle record.");
  }

  const puzzleId = value.id;
  const pieces = value.pieces.map((piece) => parsePiece(piece, puzzleId));
  const positions = pieces.map((piece) => `${piece.x},${piece.y}`);
  if (new Set(positions).size !== positions.length) {
    throw new Error(`${value.id} places more than one piece in a cell.`);
  }
  if (pieces.filter((piece) => piece.kind === "outlet").length < 1) {
    throw new Error(`${value.id} must have at least one outlet.`);
  }
  if (pieces.filter((piece) => piece.kind === "goal").length < 1) {
    throw new Error(`${value.id} must have at least one goal.`);
  }

  return { ...(value as unknown as Puzzle), pieces };
}

export function parsePuzzleCatalog(value: unknown): PuzzleCatalog {
  if (
    !isRecord(value) ||
    value.schemaVersion !== 1 ||
    value.ruleset !== "classic@1" ||
    typeof value.id !== "string" ||
    !isRecord(value.collection) ||
    typeof value.collection.id !== "string" ||
    typeof value.collection.title !== "string" ||
    typeof value.collection.description !== "string" ||
    !Array.isArray(value.puzzles) ||
    value.puzzles.length === 0
  ) {
    throw new Error("The starter puzzle catalog is invalid.");
  }

  const puzzles = value.puzzles.map(parsePuzzle);
  const ids = puzzles.map((puzzle) => puzzle.id);
  if (new Set(ids).size !== ids.length) {
    throw new Error("The starter puzzle catalog repeats a puzzle ID.");
  }

  return {
    schemaVersion: 1,
    id: value.id,
    ruleset: "classic@1",
    collection: {
      id: value.collection.id,
      title: value.collection.title,
      description: value.collection.description,
    },
    puzzles,
  };
}

export const STARTER_CATALOG = parsePuzzleCatalog(starterCatalogJson);
