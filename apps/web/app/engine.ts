import { isSwitchTopology } from "./trackTopology.ts";

export type Side = "top" | "right" | "bottom" | "left";
export type TrainColor =
  | "red"
  | "blue"
  | "yellow"
  | "orange"
  | "green"
  | "purple"
  | "brown";

export type Point = {
  x: number;
  y: number;
};

export type OutletPiece = Point & {
  kind: "outlet";
  direction: Side;
  queue: TrainColor[];
};

export type GoalPiece = Point & {
  kind: "goal";
  acceptedSides: Side[];
  required: TrainColor[];
};

export type PainterPiece = Point & {
  kind: "painter";
  segment: [Side, Side];
  color: TrainColor;
};

export type SplitterPiece = Point & {
  kind: "splitter";
  inputSide: Side;
};

export type PuzzlePiece =
  | OutletPiece
  | GoalPiece
  | (Point & { kind: "rock" })
  | PainterPiece
  | SplitterPiece;

export type Puzzle = {
  schemaVersion: 1;
  id: string;
  ruleset: "classic@1";
  contentHash: string;
  title: string;
  description?: string;
  difficulty?: "beginner" | "intermediate" | "expert" | "unrated";
  tags?: string[];
  width: number;
  height: number;
  pieces: PuzzlePiece[];
};

export type MotionPoint = {
  x: number;
  y: number;
};

type MotionSegment =
  | {
      kind: "line";
      from: MotionPoint;
      to: MotionPoint;
      length: number;
    }
  | {
      kind: "arc";
      from: MotionPoint;
      to: MotionPoint;
      center: MotionPoint;
      radius: number;
      startAngle: number;
      sweep: number;
      length: number;
    };

export type TrainMotionPath = {
  start: MotionPoint;
  end: MotionPoint;
  segments: MotionSegment[];
  totalLength: number;
};

export type TrackCell = {
  x: number;
  y: number;
  segments: [Side, Side][];
  active: number;
};

export type Solution = {
  schemaVersion: 1;
  ruleset: "classic@1";
  puzzleId: string;
  puzzleHash: string;
  tracks: TrackCell[];
};

export type RunStatus =
  | "solved"
  | "crashed"
  | "incomplete"
  | "loop"
  | "invalid";

export type SimulationPlan = {
  status: RunStatus;
  ticks: number;
  trackCount: number;
  doubleTrackCount: number;
  message: string;
  journeys: TrainJourney[];
  mergeCues: MergeCue[];
  switchChanges: Array<{
    tick: number;
    x: number;
    y: number;
    active: number;
  }>;
  path: Point[];
  engineKind: EngineAdapter["kind"];
};

export type MergeCue = Point & {
  tick: number;
  color: TrainColor;
  trainCount: number;
};

export type TrainJourney = {
  id: string;
  color: TrainColor;
  consumed?: boolean;
  finalColor?: TrainColor;
  colorChanges?: Array<{
    pathIndex: number;
    color: TrainColor;
  }>;
  emittedTick: number;
  path: Point[];
  destination?: Point;
  startDirection?: Side;
};

export type EngineAdapter = {
  kind: "wasm" | "typescript";
  run: (puzzle: Puzzle, tracks: TrackCell[]) => Promise<SimulationPlan>;
};

export type WasmEvent = {
  tick: number;
  kind: string;
  x?: number;
  y?: number;
  color?: TrainColor;
  colors?: TrainColor[];
  trainId?: number;
  trainIds?: number[];
  fromX?: number;
  fromY?: number;
  toX?: number;
  toY?: number;
  active?: number;
  message?: string;
};

type WasmResult = {
  status: RunStatus;
  ticks: number;
  trackCount: number;
  doubleTrackCount: number;
  message?: string;
  events?: WasmEvent[];
};

type WasmModule = {
  default?: (options?: {
    module_or_path: string;
  }) => Promise<unknown> | unknown;
  import_legacy_puzzle_json?: (
    puzzleId: string,
    parsedMap: string,
  ) => string | unknown;
  run_solution_json?: (
    puzzleJson: string,
    solutionJson: string,
    maxTicks: number,
  ) => string | WasmResult;
};

export type LegacyCorePuzzle = {
  schemaVersion: 1;
  id: string;
  ruleset: "classic@1";
  width: 7;
  height: 7;
  pieces: PuzzlePiece[];
};

export type LegacyCoreSolution = {
  schemaVersion: 1;
  puzzleId: string;
  tracks: TrackCell[];
};

export type LegacyPuzzleMapImport = {
  puzzle: LegacyCorePuzzle;
  solution: LegacyCoreSolution;
};

const SIDE_DELTAS: Record<Side, Point> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

const SIDES: Side[] = ["top", "right", "bottom", "left"];
const OPPOSITE_SIDES: Record<Side, Side> = {
  top: "bottom",
  right: "left",
  bottom: "top",
  left: "right",
};
const TURN_RADIUS = 0.5;

const CANONICAL_SEGMENTS: Record<string, [Side, Side]> = {
  "left,top": ["left", "top"],
  "bottom,top": ["top", "bottom"],
  "right,top": ["top", "right"],
  "bottom,left": ["left", "bottom"],
  "left,right": ["left", "right"],
  "bottom,right": ["bottom", "right"],
};

export function pointKey(point: Point): string {
  return `${point.x},${point.y}`;
}

export function samePoint(left: Point, right: Point): boolean {
  return left.x === right.x && left.y === right.y;
}

function cellCenter(point: Point): MotionPoint {
  return { x: point.x + 0.5, y: point.y + 0.5 };
}

function distance(left: MotionPoint, right: MotionPoint): number {
  return Math.hypot(right.x - left.x, right.y - left.y);
}

function shortestSweep(startAngle: number, endAngle: number): number {
  let sweep = endAngle - startAngle;
  while (sweep <= -Math.PI) sweep += Math.PI * 2;
  while (sweep > Math.PI) sweep -= Math.PI * 2;
  return sweep;
}

export function buildTrainMotionPath(
  path: Point[],
  fallbackPoint: Point = { x: 0, y: 0 },
): TrainMotionPath {
  const centers = (path.length > 0 ? path : [fallbackPoint]).map(cellCenter);
  const segments: MotionSegment[] = [];
  let current = centers[0];

  const addLine = (to: MotionPoint) => {
    const length = distance(current, to);
    if (length > Number.EPSILON) {
      segments.push({ kind: "line", from: current, to, length });
    }
    current = to;
  };

  for (let index = 1; index < centers.length - 1; index += 1) {
    const previous = centers[index - 1];
    const corner = centers[index];
    const next = centers[index + 1];
    const incoming = {
      x: corner.x - previous.x,
      y: corner.y - previous.y,
    };
    const outgoing = {
      x: next.x - corner.x,
      y: next.y - corner.y,
    };
    const isQuarterTurn =
      Math.abs(incoming.x) + Math.abs(incoming.y) === 1 &&
      Math.abs(outgoing.x) + Math.abs(outgoing.y) === 1 &&
      incoming.x * outgoing.x + incoming.y * outgoing.y === 0;

    if (!isQuarterTurn) continue;

    const entry = {
      x: corner.x - incoming.x * TURN_RADIUS,
      y: corner.y - incoming.y * TURN_RADIUS,
    };
    const exit = {
      x: corner.x + outgoing.x * TURN_RADIUS,
      y: corner.y + outgoing.y * TURN_RADIUS,
    };
    const center = {
      x: entry.x + outgoing.x * TURN_RADIUS,
      y: entry.y + outgoing.y * TURN_RADIUS,
    };
    const startAngle = Math.atan2(entry.y - center.y, entry.x - center.x);
    const endAngle = Math.atan2(exit.y - center.y, exit.x - center.x);
    const sweep = shortestSweep(startAngle, endAngle);

    addLine(entry);
    segments.push({
      kind: "arc",
      from: entry,
      to: exit,
      center,
      radius: TURN_RADIUS,
      startAngle,
      sweep,
      length: Math.abs(sweep) * TURN_RADIUS,
    });
    current = exit;
  }

  addLine(centers.at(-1) ?? centers[0]);

  return {
    start: centers[0],
    end: centers.at(-1) ?? centers[0],
    segments,
    totalLength: segments.reduce((total, segment) => total + segment.length, 0),
  };
}

export function sampleTrainMotionPath(
  motionPath: TrainMotionPath,
  progress: number,
): MotionPoint {
  if (motionPath.totalLength <= Number.EPSILON) return motionPath.start;

  let remaining =
    Math.min(1, Math.max(0, progress)) * motionPath.totalLength;
  for (const segment of motionPath.segments) {
    if (remaining > segment.length) {
      remaining -= segment.length;
      continue;
    }

    const amount = segment.length > 0 ? remaining / segment.length : 1;
    if (segment.kind === "line") {
      return {
        x: segment.from.x + (segment.to.x - segment.from.x) * amount,
        y: segment.from.y + (segment.to.y - segment.from.y) * amount,
      };
    }

    const angle = segment.startAngle + segment.sweep * amount;
    return {
      x: segment.center.x + Math.cos(angle) * segment.radius,
      y: segment.center.y + Math.sin(angle) * segment.radius,
    };
  }

  return motionPath.end;
}

export function isInside(puzzle: Puzzle, point: Point): boolean {
  return (
    point.x >= 0 &&
    point.x < puzzle.width &&
    point.y >= 0 &&
    point.y < puzzle.height
  );
}

export function areAdjacent(left: Point, right: Point): boolean {
  return Math.abs(left.x - right.x) + Math.abs(left.y - right.y) === 1;
}

export function edgeKey(left: Point, right: Point): string {
  const [first, second] = [left, right].sort((a, b) =>
    pointKey(a).localeCompare(pointKey(b)),
  );
  return `${pointKey(first)}|${pointKey(second)}`;
}

export function decodeEdge(puzzle: Puzzle, key: string): [Point, Point] | null {
  const match = /^(\d+),(\d+)\|(\d+),(\d+)$/.exec(key);
  if (!match) return null;

  const left = { x: Number(match[1]), y: Number(match[2]) };
  const right = { x: Number(match[3]), y: Number(match[4]) };
  return (
    isInside(puzzle, left) &&
    isInside(puzzle, right) &&
    areAdjacent(left, right)
  )
    ? [left, right]
    : null;
}

export function directionBetween(from: Point, to: Point): Side | null {
  const x = to.x - from.x;
  const y = to.y - from.y;
  return (
    SIDES.find(
      (side) => SIDE_DELTAS[side].x === x && SIDE_DELTAS[side].y === y,
    ) ?? null
  );
}

export function move(point: Point, side: Side): Point {
  return {
    x: point.x + SIDE_DELTAS[side].x,
    y: point.y + SIDE_DELTAS[side].y,
  };
}

export function sideOpposite(side: Side): Side {
  return OPPOSITE_SIDES[side];
}

export function connectedSides(
  puzzle: Puzzle,
  point: Point,
  edgeKeys: string[],
): Side[] {
  const sides: Side[] = [];

  for (const key of edgeKeys) {
    const decoded = decodeEdge(puzzle, key);
    if (!decoded) continue;
    const [left, right] = decoded;
    if (samePoint(left, point)) {
      const side = directionBetween(left, right);
      if (side) sides.push(side);
    } else if (samePoint(right, point)) {
      const side = directionBetween(right, left);
      if (side) sides.push(side);
    }
  }

  return SIDES.filter((side) => sides.includes(side));
}

export function trackShapeClass(sides: Side[]): string {
  if (sides.length === 0) return "";
  if (sides.length === 1) return `track-${sides[0]}`;

  const connected = new Set(sides);
  if (connected.has("top") && connected.has("bottom")) {
    return "track-top-bottom";
  }
  if (connected.has("left") && connected.has("right")) {
    return "track-left-right";
  }

  const curves: Array<[Side, Side, string]> = [
    ["left", "top", "track-left-top"],
    ["top", "right", "track-top-right"],
    ["left", "bottom", "track-left-bottom"],
    ["bottom", "right", "track-bottom-right"],
  ];
  return (
    curves.find(
      ([first, second]) => connected.has(first) && connected.has(second),
    )?.[2] ?? ""
  );
}

export function fixedPieceAt(
  puzzle: Puzzle,
  point: Point,
): PuzzlePiece | undefined {
  return puzzle.pieces.find((piece) => samePoint(piece, point));
}

export function isFixedPiece(puzzle: Puzzle, point: Point): boolean {
  return Boolean(fixedPieceAt(puzzle, point));
}

export function getPrimaryOutlet(puzzle: Puzzle): OutletPiece {
  const outlet = puzzle.pieces.find(
    (piece): piece is OutletPiece => piece.kind === "outlet",
  );
  if (!outlet) throw new Error(`Puzzle ${puzzle.id} has no outlet.`);
  return outlet;
}

export function getPrimaryGoal(puzzle: Puzzle): GoalPiece {
  const goal = puzzle.pieces.find(
    (piece): piece is GoalPiece => piece.kind === "goal",
  );
  if (!goal) throw new Error(`Puzzle ${puzzle.id} has no goal.`);
  return goal;
}

export function getOutlets(puzzle: Puzzle): OutletPiece[] {
  return puzzle.pieces.filter(
    (piece): piece is OutletPiece => piece.kind === "outlet",
  );
}

export function getGoals(puzzle: Puzzle): GoalPiece[] {
  return puzzle.pieces.filter(
    (piece): piece is GoalPiece => piece.kind === "goal",
  );
}

function fixedPieceAllowsConnection(
  piece: PuzzlePiece,
  neighbor: Point,
): boolean {
  const side = directionBetween(piece, neighbor);
  if (!side) return false;
  if (piece.kind === "outlet") return piece.direction === side;
  if (piece.kind === "goal") return piece.acceptedSides.includes(side);
  if (piece.kind === "painter") return piece.segment.includes(side);
  if (piece.kind === "splitter") {
    return (
      side === piece.inputSide ||
      (side !== piece.inputSide && side !== sideOpposite(piece.inputSide))
    );
  }
  return false;
}

export function isAllowedFixedConnection(
  puzzle: Puzzle,
  left: Point,
  right: Point,
): boolean {
  const leftPiece = fixedPieceAt(puzzle, left);
  const rightPiece = fixedPieceAt(puzzle, right);
  if (leftPiece && !fixedPieceAllowsConnection(leftPiece, right)) return false;
  if (rightPiece && !fixedPieceAllowsConnection(rightPiece, left)) return false;
  if (leftPiece || rightPiece) {
    return Boolean(leftPiece || rightPiece);
  }
  return true;
}

function canonicalSegment(sides: Side[]): [Side, Side] | null {
  if (sides.length !== 2 || sides[0] === sides[1]) return null;
  const key = [...sides].sort().join(",");
  return CANONICAL_SEGMENTS[key] ?? null;
}

export function edgesToSolution(
  puzzle: Puzzle,
  edgeKeys: string[],
): {
  solution: Solution;
  incompleteCells: Point[];
} {
  const tracks: TrackCell[] = [];
  const incompleteCells: Point[] = [];

  for (let y = 0; y < puzzle.height; y += 1) {
    for (let x = 0; x < puzzle.width; x += 1) {
      const point = { x, y };
      if (isFixedPiece(puzzle, point)) continue;
      const sides = connectedSides(puzzle, point, edgeKeys);
      if (sides.length === 0) continue;
      const segment = canonicalSegment(sides);
      if (!segment) {
        incompleteCells.push(point);
        continue;
      }
      tracks.push({ x, y, segments: [segment], active: 0 });
    }
  }

  return {
    solution: {
      schemaVersion: 1,
      ruleset: puzzle.ruleset,
      puzzleId: puzzle.id,
      puzzleHash: puzzle.contentHash,
      tracks,
    },
    incompleteCells,
  };
}

export function trackCellsToSolution(
  puzzle: Puzzle,
  tracks: TrackCell[],
): Solution {
  return {
    schemaVersion: 1,
    ruleset: puzzle.ruleset,
    puzzleId: puzzle.id,
    puzzleHash: puzzle.contentHash,
    tracks,
  };
}

function isSide(value: unknown): value is Side {
  return (
    value === "top" ||
    value === "right" ||
    value === "bottom" ||
    value === "left"
  );
}

function isTrainColor(value: unknown): value is TrainColor {
  return (
    value === "red" ||
    value === "blue" ||
    value === "yellow" ||
    value === "orange" ||
    value === "green" ||
    value === "purple" ||
    value === "brown"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isBoardCoordinate(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) < 7;
}

function parseLegacyCorePiece(value: unknown): PuzzlePiece {
  if (
    !isRecord(value) ||
    !isBoardCoordinate(value.x) ||
    !isBoardCoordinate(value.y)
  ) {
    throw new Error("The legacy importer returned an invalid fixed piece.");
  }

  const point = { x: value.x, y: value.y };
  if (value.kind === "rock") return { ...point, kind: "rock" };
  if (
    value.kind === "outlet" &&
    isSide(value.direction) &&
    Array.isArray(value.queue) &&
    value.queue.length > 0 &&
    value.queue.length <= 12 &&
    value.queue.every(isTrainColor)
  ) {
    return {
      ...point,
      kind: "outlet",
      direction: value.direction,
      queue: [...value.queue],
    };
  }
  if (
    value.kind === "goal" &&
    Array.isArray(value.acceptedSides) &&
    value.acceptedSides.length > 0 &&
    value.acceptedSides.length <= 4 &&
    new Set(value.acceptedSides).size === value.acceptedSides.length &&
    value.acceptedSides.every(isSide) &&
    Array.isArray(value.required) &&
    value.required.length > 0 &&
    value.required.length <= 12 &&
    value.required.every(isTrainColor)
  ) {
    return {
      ...point,
      kind: "goal",
      acceptedSides: [...value.acceptedSides],
      required: [...value.required],
    };
  }
  if (
    value.kind === "painter" &&
    Array.isArray(value.segment) &&
    value.segment.length === 2 &&
    isSide(value.segment[0]) &&
    isSide(value.segment[1]) &&
    canonicalSegment(value.segment) !== null &&
    isTrainColor(value.color)
  ) {
    return {
      ...point,
      kind: "painter",
      segment: canonicalSegment(value.segment) as [Side, Side],
      color: value.color,
    };
  }
  if (value.kind === "splitter" && isSide(value.inputSide)) {
    return { ...point, kind: "splitter", inputSide: value.inputSide };
  }

  throw new Error(
    "The legacy importer returned a fixed piece this app cannot display.",
  );
}

function parseLegacyCoreTracks(value: unknown): TrackCell[] {
  if (!Array.isArray(value) || value.length > 49) {
    throw new Error("The legacy importer returned an invalid track list.");
  }

  const positions = new Set<string>();
  return value.map((candidate) => {
    if (
      !isRecord(candidate) ||
      !isBoardCoordinate(candidate.x) ||
      !isBoardCoordinate(candidate.y) ||
      !Array.isArray(candidate.segments) ||
      candidate.segments.length < 1 ||
      candidate.segments.length > 2 ||
      !Number.isInteger(candidate.active) ||
      Number(candidate.active) < 0 ||
      Number(candidate.active) >= candidate.segments.length
    ) {
      throw new Error("The legacy importer returned an invalid track tile.");
    }
    const position = `${candidate.x},${candidate.y}`;
    if (positions.has(position)) {
      throw new Error("The legacy importer repeated a track tile.");
    }
    positions.add(position);

    const segments = candidate.segments.map((segment) => {
      if (
        !Array.isArray(segment) ||
        segment.length !== 2 ||
        !isSide(segment[0]) ||
        !isSide(segment[1])
      ) {
        throw new Error(
          "The legacy importer returned an invalid track segment.",
        );
      }
      const canonical = canonicalSegment(segment);
      if (!canonical) {
        throw new Error(
          "The legacy importer returned an invalid track segment.",
        );
      }
      return canonical;
    });
    if (new Set(segments.map((segment) => segment.join(","))).size !== segments.length) {
      throw new Error("The legacy importer repeated a track segment.");
    }

    return {
      x: candidate.x,
      y: candidate.y,
      segments,
      active: Number(candidate.active),
    };
  });
}

export function normalizeLegacyPuzzleMapImport(
  puzzleId: string,
  value: unknown,
): LegacyPuzzleMapImport {
  const parsed =
    typeof value === "string" ? (JSON.parse(value) as unknown) : value;
  if (!isRecord(parsed)) {
    throw new Error("The legacy importer returned an invalid response.");
  }
  if (parsed.ok !== true) {
    const error = isRecord(parsed.error) ? parsed.error : null;
    throw new Error(
      typeof error?.message === "string"
        ? error.message
        : "That legacy puzzle map could not be imported.",
    );
  }
  if (!isRecord(parsed.puzzle) || !isRecord(parsed.solution)) {
    throw new Error("The legacy importer returned an incomplete response.");
  }

  const rawPuzzle = parsed.puzzle;
  if (
    rawPuzzle.schemaVersion !== 1 ||
    rawPuzzle.id !== puzzleId ||
    rawPuzzle.ruleset !== "classic@1" ||
    rawPuzzle.width !== 7 ||
    rawPuzzle.height !== 7 ||
    !Array.isArray(rawPuzzle.pieces)
  ) {
    throw new Error("The legacy importer returned an invalid puzzle.");
  }
  const pieces = rawPuzzle.pieces.map(parseLegacyCorePiece);
  if (
    !pieces.some((piece) => piece.kind === "outlet") ||
    !pieces.some((piece) => piece.kind === "goal")
  ) {
    throw new Error(
      "The legacy importer returned a puzzle without a start or goal.",
    );
  }
  const positions = pieces.map((piece) => pointKey(piece));
  if (new Set(positions).size !== positions.length) {
    throw new Error("The legacy importer placed two pieces in one cell.");
  }

  const rawSolution = parsed.solution;
  if (
    rawSolution.schemaVersion !== 1 ||
    rawSolution.puzzleId !== puzzleId
  ) {
    throw new Error("The legacy importer returned an invalid solution.");
  }

  return {
    puzzle: {
      schemaVersion: 1,
      id: puzzleId,
      ruleset: "classic@1",
      width: 7,
      height: 7,
      pieces,
    },
    solution: {
      schemaVersion: 1,
      puzzleId,
      tracks: parseLegacyCoreTracks(rawSolution.tracks),
    },
  };
}

export function solutionToEdges(puzzle: Puzzle, value: unknown): string[] {
  if (!value || typeof value !== "object") {
    throw new Error("The file does not contain a solution object.");
  }

  const candidate = value as Partial<Solution>;
  if (candidate.schemaVersion !== 1) {
    throw new Error("Only schema version 1 solutions are supported.");
  }
  if (candidate.ruleset !== puzzle.ruleset) {
    throw new Error("That solution uses a different ruleset.");
  }
  if (candidate.puzzleId !== puzzle.id) {
    throw new Error("That solution belongs to a different puzzle.");
  }
  if (candidate.puzzleHash !== puzzle.contentHash) {
    throw new Error("That solution belongs to a different puzzle revision.");
  }
  if (!Array.isArray(candidate.tracks)) {
    throw new Error("The solution is missing its tracks list.");
  }

  const halfEdges = new Set<string>();
  const cells = new Set<string>();

  for (const track of candidate.tracks) {
    if (
      !track ||
      !Number.isInteger(track.x) ||
      !Number.isInteger(track.y) ||
      !isInside(puzzle, track) ||
      isFixedPiece(puzzle, track)
    ) {
      throw new Error("A track tile has invalid coordinates.");
    }
    if (cells.has(pointKey(track))) {
      throw new Error("A track tile appears more than once.");
    }
    cells.add(pointKey(track));
    if (!Array.isArray(track.segments) || track.segments.length !== 1) {
      throw new Error(
        "Legacy edge conversion only supports one track segment per tile.",
      );
    }

    const segment = track.segments[0];
    if (
      !Array.isArray(segment) ||
      segment.length !== 2 ||
      !isSide(segment[0]) ||
      !isSide(segment[1]) ||
      segment[0] === segment[1]
    ) {
      throw new Error("A track segment has invalid sides.");
    }

    for (const side of segment) {
      const neighbor = move(track, side);
      if (!isInside(puzzle, neighbor)) {
        throw new Error("A track points outside the board.");
      }
      if (
        isFixedPiece(puzzle, neighbor) &&
        !isAllowedFixedConnection(puzzle, track, neighbor)
      ) {
        throw new Error("A track points into a blocked fixed piece.");
      }
      halfEdges.add(`${pointKey(track)}>${pointKey(neighbor)}`);
    }
  }

  const edges = new Set<string>();
  for (const halfEdge of halfEdges) {
    const [fromKey, toKey] = halfEdge.split(">");
    const [fromX, fromY] = fromKey.split(",").map(Number);
    const [toX, toY] = toKey.split(",").map(Number);
    const from = { x: fromX, y: fromY };
    const to = { x: toX, y: toY };
    const reciprocal = `${toKey}>${fromKey}`;

    if (
      halfEdges.has(reciprocal) ||
      (isFixedPiece(puzzle, to) &&
        isAllowedFixedConnection(puzzle, from, to))
    ) {
      edges.add(edgeKey(from, to));
    }
  }

  return [...edges].sort();
}

export function trackTileCount(puzzle: Puzzle, edgeKeys: string[]): number {
  const occupied = new Set<string>();
  for (const key of edgeKeys) {
    const decoded = decodeEdge(puzzle, key);
    if (!decoded) continue;
    for (const point of decoded) {
      if (!isFixedPiece(puzzle, point)) occupied.add(pointKey(point));
    }
  }
  return occupied.size;
}

export function trackCellsToEdges(
  puzzle: Puzzle,
  tracks: TrackCell[],
): string[] {
  const byCell = new Map(tracks.map((track) => [pointKey(track), track]));
  const edges = new Set<string>();

  for (const track of tracks) {
    for (const segment of track.segments) {
      for (const side of segment) {
        const neighbor = move(track, side);
        if (!isInside(puzzle, neighbor)) continue;
        const fixed = fixedPieceAt(puzzle, neighbor);
        if (fixed) {
          if (isAllowedFixedConnection(puzzle, track, neighbor)) {
            edges.add(edgeKey(track, neighbor));
          }
          continue;
        }

        const neighborTrack = byCell.get(pointKey(neighbor));
        if (
          neighborTrack?.segments.some((candidate) =>
            candidate.includes(sideOpposite(side)),
          )
        ) {
          edges.add(edgeKey(track, neighbor));
        }
      }
    }
  }

  return [...edges].sort();
}

function neighbors(
  puzzle: Puzzle,
  point: Point,
  edgeKeys: string[],
): Point[] {
  const found: Point[] = [];
  for (const key of edgeKeys) {
    const decoded = decodeEdge(puzzle, key);
    if (!decoded) continue;
    const [left, right] = decoded;
    if (samePoint(left, point)) found.push(right);
    if (samePoint(right, point)) found.push(left);
  }
  return found.sort((a, b) => pointKey(a).localeCompare(pointKey(b)));
}

type FallbackTrackState = {
  tracks: Map<string, TrackCell>;
  switches: Map<string, number>;
};

function trackExit(
  trackState: FallbackTrackState,
  point: Point,
  previous: Point,
): Point | null {
  const track = trackState.tracks.get(pointKey(point));
  const incoming = directionBetween(point, previous);
  if (!track || !incoming) return null;
  const active = trackState.switches.get(pointKey(point)) ?? track.active;

  for (let offset = 0; offset < track.segments.length; offset += 1) {
    const segmentIndex = (active + offset) % track.segments.length;
    const segment = track.segments[segmentIndex];
    if (!segment.includes(incoming)) continue;
    const exit = segment.find((side) => side !== incoming);
    if (!exit) return null;
    if (isSwitchTopology(track)) {
      trackState.switches.set(
        pointKey(point),
        (active + 1) % track.segments.length,
      );
    }
    return move(point, exit);
  }
  return null;
}

type JourneyTrace = {
  journey: TrainJourney;
  status: RunStatus;
  ticks: number;
  message: string;
};

function removeRequiredColor(
  requirements: Map<string, TrainColor[]>,
  goal: GoalPiece,
  color: TrainColor,
): boolean {
  const remaining = requirements.get(pointKey(goal)) ?? [];
  const match = remaining.indexOf(color);
  if (match < 0) return false;
  remaining.splice(match, 1);
  return true;
}

function traceJourney(
  puzzle: Puzzle,
  edgeKeys: string[],
  outlet: OutletPiece,
  color: TrainColor,
  queueIndex: number,
  requirements: Map<string, TrainColor[]>,
  trackState?: FallbackTrackState,
): JourneyTrace {
  const goals = getGoals(puzzle);
  const path: Point[] = [outlet];
  const journey: TrainJourney = {
    id: `${pointKey(outlet)}:${queueIndex}`,
    color,
    emittedTick: queueIndex + 1,
    path,
  };
  const first = move(outlet, outlet.direction);

  if (
    !isInside(puzzle, first) ||
    !edgeKeys.includes(edgeKey(outlet, first))
  ) {
    return {
      journey,
      status: "incomplete",
      ticks: 0,
      message: `A ${color} train needs track leaving START to the ${outlet.direction}.`,
    };
  }

  let previous: Point = outlet;
  let current = first;
  const visited = new Set<string>();
  path.push(current);

  for (let tick = 1; tick <= 128; tick += 1) {
    const traversed = edgeKey(previous, current);
    if (visited.has(traversed)) {
      return {
        journey,
        status: "loop",
        ticks: tick,
        message: `A ${color} train is caught in a loop.`,
      };
    }
    visited.add(traversed);

    if (fixedPieceAt(puzzle, current)?.kind === "rock") {
      return {
        journey,
        status: "crashed",
        ticks: tick,
        message: "A train crashed into a rock.",
      };
    }

    const goal = goals.find((candidate) => samePoint(candidate, current));
    if (goal) {
      const enteredFrom = directionBetween(goal, previous);
      const acceptedSide =
        enteredFrom !== null && goal.acceptedSides.includes(enteredFrom);
      const acceptedColor =
        acceptedSide && removeRequiredColor(requirements, goal, color);
      if (acceptedSide && acceptedColor) {
        journey.destination = { x: goal.x, y: goal.y };
        return {
          journey,
          status: "solved",
          ticks: tick,
          message: `${color} train delivered.`,
        };
      }
      return {
        journey,
        status: "crashed",
        ticks: tick,
        message: acceptedSide
          ? `That GOAL is not waiting for a ${color} train.`
          : "A train entered GOAL from the wrong side.",
      };
    }

    const trackStateExit = trackState
      ? trackExit(trackState, current, previous)
      : null;
    const exits = trackState
      ? trackStateExit &&
        edgeKeys.includes(edgeKey(current, trackStateExit))
        ? [trackStateExit]
        : []
      : neighbors(puzzle, current, edgeKeys).filter(
          (point) => !samePoint(point, previous),
        );

    if (exits.length === 0) {
      return {
        journey,
        status: "incomplete",
        ticks: tick,
        message: `The track ends before a ${color} train reaches a goal.`,
      };
    }
    if (exits.length > 1) {
      return {
        journey,
        status: "crashed",
        ticks: tick,
        message: "This starter yard supports one clear route through each tile.",
      };
    }

    previous = current;
    current = exits[0];
    path.push(current);
  }

  return {
    journey,
    status: "loop",
    ticks: 128,
    message: "A route did not finish within 128 ticks.",
  };
}

export function fallbackSimulation(
  puzzle: Puzzle,
  tracksOrEdges: TrackCell[] | string[],
): SimulationPlan {
  const isLegacyEdgeList =
    tracksOrEdges.length > 0 && typeof tracksOrEdges[0] === "string";
  const tracks = isLegacyEdgeList ? [] : (tracksOrEdges as TrackCell[]);
  const edgeKeys = isLegacyEdgeList
    ? (tracksOrEdges as string[])
    : trackCellsToEdges(puzzle, tracks);
  const trackState = isLegacyEdgeList
    ? undefined
    : {
        tracks: new Map(tracks.map((track) => [pointKey(track), track])),
        switches: new Map(
          tracks.map((track) => [pointKey(track), track.active]),
        ),
      };
  const outlets = getOutlets(puzzle);
  const advancedPiece = puzzle.pieces.find(
    (piece) => piece.kind === "painter" || piece.kind === "splitter",
  );
  const mergingPuzzle = puzzle.tags?.includes("merging") === true;
  if (advancedPiece || mergingPuzzle) {
    const fallbackPoint = outlets[0] ?? { x: 0, y: 0 };
    return {
      status: "invalid",
      ticks: 0,
      trackCount: isLegacyEdgeList
        ? trackTileCount(puzzle, edgeKeys)
        : tracks.length,
      doubleTrackCount: tracks.filter(
        (track) => track.segments.length === 2,
      ).length,
      message: mergingPuzzle
        ? "Combiner puzzles require the full Trainyard engine."
        : "Painter and splitter puzzles require the full Trainyard engine.",
      journeys: [],
      mergeCues: [],
      switchChanges: [],
      path: [fallbackPoint],
      engineKind: "typescript",
    };
  }
  const requirements = new Map(
    getGoals(puzzle).map((goal) => [pointKey(goal), [...goal.required]]),
  );
  const traces = outlets.flatMap((outlet) =>
    outlet.queue.map((color, queueIndex) =>
      traceJourney(
        puzzle,
        edgeKeys,
        outlet,
        color,
        queueIndex,
        requirements,
        trackState,
      ),
    ),
  );
  const journeys = traces.map(({ journey }) => journey);
  const failure = traces.find(({ status }) => status !== "solved");
  const hasUnfilledGoal = [...requirements.values()].some(
    (required) => required.length > 0,
  );
  const status: RunStatus = failure
    ? failure.status
    : hasUnfilledGoal
      ? "incomplete"
      : "solved";
  const fallbackPoint = outlets[0] ?? { x: 0, y: 0 };
  const path = journeys[0]?.path ?? [fallbackPoint];

  return {
    status,
    ticks: Math.max(0, ...traces.map(({ ticks }) => ticks)),
    trackCount: isLegacyEdgeList
      ? trackTileCount(puzzle, edgeKeys)
      : tracks.length,
    doubleTrackCount: tracks.filter((track) => track.segments.length === 2)
      .length,
    message:
      failure?.message ??
      (hasUnfilledGoal
        ? "Every GOAL still needs its matching trains."
        : `${puzzle.title} complete.`),
    journeys,
    mergeCues: [],
    switchChanges: [],
    path,
    engineKind: "typescript",
  };
}

function validEventPoint(
  puzzle: Puzzle,
  x: unknown,
  y: unknown,
): Point | null {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
  const point = { x: Number(x), y: Number(y) };
  return isInside(puzzle, point) ? point : null;
}

type JourneyBuilder = TrainJourney & {
  lastColor: TrainColor;
};

export function journeysFromWasmEvents(
  puzzle: Puzzle,
  events: WasmEvent[],
): TrainJourney[] {
  const activeBuilders = new Map<number, JourneyBuilder>();
  const allBuilders: JourneyBuilder[] = [];

  const builderFor = (
    trainId: number,
    tick: number,
    point: Point,
    color: TrainColor,
  ): JourneyBuilder => {
    const existing = activeBuilders.get(trainId);
    if (existing) return existing;
    const builder: JourneyBuilder = {
      id: `train-${trainId}`,
      color,
      finalColor: color,
      colorChanges: [{ pathIndex: 0, color }],
      lastColor: color,
      emittedTick: tick,
      path: [point],
    };
    activeBuilders.set(trainId, builder);
    allBuilders.push(builder);
    return builder;
  };

  for (const event of events) {
    if (event.kind === "split") {
      const point = validEventPoint(puzzle, event.x, event.y);
      const explicitTrainIds = Array.isArray(event.trainIds)
        ? event.trainIds.filter(Number.isInteger).map(Number)
        : [];
      const colors = Array.isArray(event.colors)
        ? event.colors.filter(isTrainColor)
        : [];
      const inferredTrainIds = point
        ? events.flatMap((candidate) => {
            const from = validEventPoint(
              puzzle,
              candidate.fromX,
              candidate.fromY,
            );
            return candidate.kind === "moved" &&
              candidate.tick === event.tick &&
              from &&
              samePoint(from, point) &&
              Number.isInteger(candidate.trainId)
              ? [Number(candidate.trainId)]
              : [];
          })
        : [];
      const trainIds =
        explicitTrainIds.length === colors.length
          ? explicitTrainIds
          : [...new Set(inferredTrainIds)].slice(0, colors.length);
      if (
        !point ||
        trainIds.length !== 2 ||
        colors.length !== trainIds.length
      ) {
        continue;
      }

      const parentId = Number.isInteger(event.trainId)
        ? Number(event.trainId)
        : trainIds[0];
      const incoming = activeBuilders.get(parentId);
      if (incoming) {
        const lastPoint = incoming.path.at(-1);
        if (!lastPoint || !samePoint(lastPoint, point)) {
          incoming.path.push(point);
        }
        incoming.consumed = true;
      }

      trainIds.forEach((trainId, index) => {
        const color = colors[index];
        const builder: JourneyBuilder = {
          id: `train-${trainId}-split-${event.tick}-${index}`,
          color,
          finalColor: color,
          colorChanges: [{ pathIndex: 0, color }],
          lastColor: color,
          emittedTick: event.tick,
          path: [point],
        };
        activeBuilders.set(trainId, builder);
        allBuilders.push(builder);
      });
      continue;
    }

    if (!Number.isInteger(event.trainId) || !event.color) continue;
    const trainId = Number(event.trainId);

    if (event.kind === "emitted") {
      const point = validEventPoint(puzzle, event.x, event.y);
      if (point) builderFor(trainId, event.tick, point, event.color);
      continue;
    }

    if (event.kind === "moved") {
      const from = validEventPoint(puzzle, event.fromX, event.fromY);
      const to = validEventPoint(puzzle, event.toX, event.toY);
      if (!from || !to || !areAdjacent(from, to)) continue;
      const builder = builderFor(trainId, event.tick, from, event.color);
      const lastPoint = builder.path.at(-1);
      if (!lastPoint || !samePoint(lastPoint, from)) {
        builder.path.push(from);
      }
      const fromIndex = builder.path.length - 1;
      if (builder.lastColor !== event.color) {
        builder.colorChanges?.push({
          pathIndex: fromIndex,
          color: event.color,
        });
        builder.lastColor = event.color;
      }
      builder.finalColor = event.color;
      builder.path.push(to);
      builder.startDirection ??= directionBetween(from, to) ?? undefined;
      continue;
    }

    if (event.kind === "mixed" || event.kind === "painted") {
      const point = validEventPoint(puzzle, event.x, event.y);
      if (!point) continue;
      const builder = activeBuilders.get(trainId);
      if (!builder) continue;
      if (event.kind === "mixed" && Array.isArray(event.trainIds)) {
        for (const consumedId of event.trainIds) {
          if (
            Number.isInteger(consumedId) &&
            consumedId !== trainId
          ) {
            const consumed = activeBuilders.get(Number(consumedId));
            if (consumed) consumed.consumed = true;
          }
        }
      }
      let pathIndex = -1;
      builder.path.forEach((candidate, index) => {
        if (samePoint(candidate, point)) pathIndex = index;
      });
      if (pathIndex < 0) continue;
      if (builder.lastColor !== event.color) {
        builder.colorChanges?.push({
          pathIndex,
          color: event.color,
        });
        builder.lastColor = event.color;
      }
      builder.finalColor = event.color;
      continue;
    }

    if (event.kind === "delivered") {
      const point = validEventPoint(puzzle, event.x, event.y);
      if (!point) continue;
      const builder = builderFor(trainId, event.tick, point, event.color);
      builder.destination = point;
      builder.finalColor = event.color;
    }
  }

  return allBuilders
    .sort(
      (left, right) =>
        left.emittedTick - right.emittedTick ||
        left.id.localeCompare(right.id),
    )
    .map(
      (builder): TrainJourney => ({
        id: builder.id,
        color: builder.color,
        ...(builder.consumed ? { consumed: true } : {}),
        finalColor: builder.finalColor,
        colorChanges: builder.colorChanges,
        emittedTick: builder.emittedTick,
        path: builder.path,
        destination: builder.destination,
        startDirection: builder.startDirection,
      }),
    );
}

export function normalizeWasmResult(
  puzzle: Puzzle,
  result: string | WasmResult,
  fallback: SimulationPlan,
): SimulationPlan {
  const parsed =
    typeof result === "string" ? (JSON.parse(result) as WasmResult) : result;
  const statuses: RunStatus[] = [
    "solved",
    "crashed",
    "incomplete",
    "loop",
    "invalid",
  ];

  if (!parsed || !statuses.includes(parsed.status)) {
    throw new Error("The WASM engine returned an unknown status.");
  }

  const replayJourneys = Array.isArray(parsed.events)
    ? journeysFromWasmEvents(puzzle, parsed.events)
    : [];
  const journeys =
    replayJourneys.length > 0 ? replayJourneys : fallback.journeys;
  const switchChanges = (parsed.events ?? []).flatMap((event) => {
    const point = validEventPoint(puzzle, event.x, event.y);
    return event.kind === "switchChanged" &&
      point &&
      Number.isInteger(event.active) &&
      Number(event.active) >= 0
      ? [
          {
            tick: event.tick,
            x: point.x,
            y: point.y,
            active: Number(event.active),
          },
        ]
      : [];
  });
  const mergeCues = (parsed.events ?? []).flatMap((event) => {
    const point = validEventPoint(puzzle, event.x, event.y);
    const trainIds = Array.isArray(event.trainIds)
      ? event.trainIds.filter(Number.isInteger)
      : [];
    return event.kind === "mixed" &&
      point &&
      isTrainColor(event.color) &&
      Number.isInteger(event.tick) &&
      event.tick >= 0 &&
      new Set(trainIds).size > 1
      ? [
          {
            tick: event.tick,
            x: point.x,
            y: point.y,
            color: event.color,
            trainCount: new Set(trainIds).size,
          },
        ]
      : [];
  });

  return {
    ...fallback,
    engineKind: "wasm",
    status: parsed.status,
    ticks: Number.isFinite(parsed.ticks) ? parsed.ticks : fallback.ticks,
    trackCount: Number.isFinite(parsed.trackCount)
      ? parsed.trackCount
      : fallback.trackCount,
    doubleTrackCount: Number.isFinite(parsed.doubleTrackCount)
      ? parsed.doubleTrackCount
      : fallback.doubleTrackCount,
    message:
      parsed.message ||
      (parsed.status === "solved"
        ? `${puzzle.title} complete.`
        : fallback.message),
    journeys,
    mergeCues,
    switchChanges,
    path: journeys[0]?.path ?? fallback.path,
  };
}

function typescriptAdapter(): EngineAdapter {
  return {
    kind: "typescript",
    run: async (puzzle, tracks) => fallbackSimulation(puzzle, tracks),
  };
}

let enginePromise: Promise<EngineAdapter> | null = null;
let wasmModulePromise: Promise<WasmModule> | null = null;

async function importWasmModule(): Promise<WasmModule> {
  const response = await fetch("./wasm/trainyard_core.js", {
    cache: "no-cache",
  });
  if (!response.ok) {
    throw new Error(`Unable to load the WASM binding (${response.status}).`);
  }

  const moduleUrl = URL.createObjectURL(
    new Blob([await response.text()], { type: "text/javascript" }),
  );
  try {
    return (await import(/* @vite-ignore */ moduleUrl)) as WasmModule;
  } finally {
    URL.revokeObjectURL(moduleUrl);
  }
}

function loadWasmModule(): Promise<WasmModule> {
  if (wasmModulePromise) return wasmModulePromise;

  wasmModulePromise = (async () => {
    const wasmModule = await importWasmModule();
    if (typeof wasmModule.default === "function") {
      await wasmModule.default({
        module_or_path: "./wasm/trainyard_core_bg.wasm",
      });
    }
    return wasmModule;
  })();
  return wasmModulePromise;
}

export async function importLegacyPuzzleMap(
  puzzleId: string,
  parsedMap: string,
): Promise<LegacyPuzzleMapImport> {
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(puzzleId) ||
    new TextEncoder().encode(puzzleId).byteLength > 96
  ) {
    throw new Error("The legacy puzzle ID is invalid.");
  }
  if (
    typeof parsedMap !== "string" ||
    new TextEncoder().encode(parsedMap).byteLength > 16 * 1024
  ) {
    throw new Error("The legacy puzzle map is too large.");
  }

  const wasmModule = await loadWasmModule();
  if (typeof wasmModule.import_legacy_puzzle_json !== "function") {
    throw new Error(
      "This OpenTrainyard build does not include the legacy puzzle importer.",
    );
  }
  return normalizeLegacyPuzzleMapImport(
    puzzleId,
    wasmModule.import_legacy_puzzle_json(puzzleId, parsedMap),
  );
}

export function loadEngine(): Promise<EngineAdapter> {
  if (enginePromise) return enginePromise;

  enginePromise = (async () => {
    try {
      const wasmModule = await loadWasmModule();
      if (typeof wasmModule.run_solution_json !== "function") {
        throw new Error("run_solution_json is not exported");
      }

      return {
        kind: "wasm",
        run: async (puzzle: Puzzle, tracks: TrackCell[]) => {
          const fallback = fallbackSimulation(puzzle, tracks);
          const solution = trackCellsToSolution(puzzle, tracks);

          try {
            const result = wasmModule.run_solution_json?.(
              JSON.stringify(puzzle),
              JSON.stringify(solution),
              128,
            );
            if (result === undefined) throw new Error("No engine result");
            return normalizeWasmResult(puzzle, result, fallback);
          } catch {
            return fallback;
          }
        },
      } satisfies EngineAdapter;
    } catch {
      return typescriptAdapter();
    }
  })();

  return enginePromise;
}
