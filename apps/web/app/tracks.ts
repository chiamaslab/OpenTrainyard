import {
  areAdjacent,
  decodeEdge,
  directionBetween,
  fixedPieceAt,
  isAllowedFixedConnection,
  isFixedPiece,
  isInside,
  move,
  pointKey,
  sideOpposite,
  type Point,
  type Puzzle,
  type Side,
  type Solution,
  type TrackCell,
} from "./engine.ts";
import {
  isPassiveDoubleTopology,
  isSwitchTopology,
} from "./trackTopology.ts";

export type DraftTrackSegment = [Side] | [Side, Side];

export type DraftTrackCell = {
  x: number;
  y: number;
  segments: DraftTrackSegment[];
  active: number;
};

export type DraftEditResult = {
  tracks: DraftTrackCell[];
  changed: boolean;
  error?: string;
};

const SIDES: Side[] = ["top", "right", "bottom", "left"];
const SIDE_RANK: Record<Side, number> = {
  left: 0,
  top: 1,
  bottom: 2,
  right: 3,
};
const SIDE_NAMES: Record<Side, string> = {
  top: "north",
  right: "east",
  bottom: "south",
  left: "west",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function isSide(value: unknown): value is Side {
  return SIDES.includes(value as Side);
}

function canonicalSegment(first: Side, second: Side): [Side, Side] {
  return SIDE_RANK[first] < SIDE_RANK[second]
    ? [first, second]
    : [second, first];
}

function segmentKey(segment: readonly Side[]): string {
  return segment.join(",");
}

function normalizeSegment(value: unknown): DraftTrackSegment | null {
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > 2 ||
    !value.every(isSide) ||
    new Set(value).size !== value.length
  ) {
    return null;
  }
  if (value.length === 1) return [value[0]];
  return canonicalSegment(value[0], value[1]);
}

function sortTracks(tracks: DraftTrackCell[]): DraftTrackCell[] {
  return tracks.sort((left, right) => left.y - right.y || left.x - right.x);
}

function cloneTracks(tracks: DraftTrackCell[]): DraftTrackCell[] {
  return tracks.map((track) => ({
    ...track,
    segments: track.segments.map((segment) => [...segment] as DraftTrackSegment),
  }));
}

function locallyAllowedSegment(
  puzzle: Puzzle,
  point: Point,
  segment: DraftTrackSegment,
): boolean {
  return segment.every((side) => {
    const neighbor = move(point, side);
    return (
      isInside(puzzle, neighbor) &&
      (!isFixedPiece(puzzle, neighbor) ||
        isAllowedFixedConnection(puzzle, point, neighbor))
    );
  });
}

export function normalizeDraftTracks(
  puzzle: Puzzle,
  value: unknown,
): DraftTrackCell[] {
  if (!Array.isArray(value)) return [];
  const byCell = new Map<string, DraftTrackCell>();

  for (const candidate of value) {
    if (
      !isRecord(candidate) ||
      !Number.isInteger(candidate.x) ||
      !Number.isInteger(candidate.y)
    ) {
      continue;
    }
    const point = { x: Number(candidate.x), y: Number(candidate.y) };
    if (!isInside(puzzle, point) || isFixedPiece(puzzle, point)) continue;
    if (!Array.isArray(candidate.segments)) continue;

    const segments = candidate.segments
      .map(normalizeSegment)
      .filter(
        (segment): segment is DraftTrackSegment =>
          segment !== null && locallyAllowedSegment(puzzle, point, segment),
      );
    if (segments.length === 0) continue;

    const key = pointKey(point);
    const current = byCell.get(key) ?? {
      ...point,
      segments: [],
      active: 0,
    };
    for (const segment of segments) {
      if (
        current.segments.length < 2 &&
        !current.segments.some(
          (existing) => segmentKey(existing) === segmentKey(segment),
        )
      ) {
        current.segments.push(segment);
      }
    }
    const requestedActive = Number(candidate.active);
    if (
      Number.isInteger(requestedActive) &&
      requestedActive >= 0 &&
      requestedActive < current.segments.length
    ) {
      current.active = requestedActive;
    }
    current.active = Math.min(current.active, current.segments.length - 1);
    byCell.set(key, current);
  }

  return sortTracks([...byCell.values()]);
}

export function draftTrackAt(
  tracks: DraftTrackCell[],
  point: Point,
): DraftTrackCell | undefined {
  return tracks.find((track) => track.x === point.x && track.y === point.y);
}

export function draftTrackCount(tracks: DraftTrackCell[]): number {
  return tracks.length;
}

export function isDraftCrossing(
  track: Pick<DraftTrackCell, "segments">,
): boolean {
  if (
    track.segments.length !== 2 ||
    track.segments.some((segment) => segment.length !== 2)
  ) {
    return false;
  }
  const keys = new Set(track.segments.map(segmentKey));
  return keys.has("left,right") && keys.has("top,bottom");
}

export function isDraftSwitch(
  track: Pick<DraftTrackCell, "segments">,
): boolean {
  return isSwitchTopology(track);
}

export function isDraftPassiveDoubleTrack(
  track: Pick<DraftTrackCell, "segments">,
): boolean {
  return isPassiveDoubleTopology(track);
}

export function appendDraftPathPoint(path: Point[], point: Point): Point[] {
  const next = path.map((candidate) => ({ ...candidate }));
  const last = next.at(-1);
  if (last && last.x === point.x && last.y === point.y) return next;
  const previous = next.at(-2);
  if (previous && previous.x === point.x && previous.y === point.y) {
    next.pop();
    return next;
  }
  next.push({ ...point });
  return next;
}

function normalizedPath(puzzle: Puzzle, path: Point[]): {
  path: Point[];
  error?: string;
} {
  const collapsed: Point[] = [];
  for (const point of path) {
    if (!isInside(puzzle, point)) {
      return { path: collapsed, error: "The track left the board." };
    }
    const next = appendDraftPathPoint(collapsed, point);
    collapsed.splice(0, collapsed.length, ...next);
  }

  for (let index = 1; index < collapsed.length; index += 1) {
    const previous = collapsed[index - 1];
    const current = collapsed[index];
    if (!areAdjacent(previous, current)) {
      return {
        path: collapsed.slice(0, index),
        error: "Draw through adjacent tiles without skipping a cell.",
      };
    }
    if (!isAllowedFixedConnection(puzzle, previous, current)) {
      const blockedPieces = [previous, current]
        .map((point) => fixedPieceAt(puzzle, point))
        .filter((piece) => piece !== undefined);
      const blockedByRock = blockedPieces.some(
        (piece) => piece.kind === "rock",
      );
      const blockedByPainter = blockedPieces.some(
        (piece) => piece.kind === "painter",
      );
      const blockedBySplitter = blockedPieces.some(
        (piece) => piece.kind === "splitter",
      );
      return {
        path: collapsed.slice(0, index),
        error: blockedByRock
          ? "Tracks cannot pass through rocks."
          : blockedByPainter
            ? "Painters only connect through their visible rails."
            : blockedBySplitter
              ? "Splitters connect through their marked input and two outputs."
              : "START and GOAL stations only connect through their marked side.",
      };
    }
  }
  return { path: collapsed };
}

function candidateAt(path: Point[], index: number): DraftTrackSegment | null {
  const point = path[index];
  const previous = path[index - 1];
  const next = path[index + 1];
  const sides = [
    previous ? directionBetween(point, previous) : null,
    next ? directionBetween(point, next) : null,
  ].filter((side): side is Side => side !== null);
  if (sides.length === 0 || new Set(sides).size !== sides.length) return null;
  return sides.length === 1
    ? [sides[0]]
    : canonicalSegment(sides[0], sides[1]);
}

function addSegment(
  track: DraftTrackCell,
  candidate: DraftTrackSegment,
  entrySide: Side | null,
): string | null {
  if (
    track.segments.some(
      (segment) => segmentKey(segment) === segmentKey(candidate),
    )
  ) {
    return null;
  }

  if (candidate.length === 1) {
    const side = candidate[0];
    const stubIndex = track.segments.findIndex(
      (segment) => segment.length === 1,
    );
    const sideAlreadyUsed = track.segments.some((segment) =>
      segment.includes(side),
    );
    if (sideAlreadyUsed) {
      if (stubIndex >= 0) {
        const stubSide = track.segments[stubIndex][0];
        if (stubSide !== side) {
          track.segments[stubIndex] = canonicalSegment(stubSide, side);
        }
      }
      return null;
    }
    if (stubIndex >= 0) {
      track.segments[stubIndex] = canonicalSegment(
        track.segments[stubIndex][0],
        side,
      );
      return null;
    }
    if (track.segments.length < 2) {
      track.segments.push(candidate);
      return null;
    }
    return "A track tile can hold at most two routes.";
  }

  const matchingStubIndices = track.segments.flatMap((segment, index) =>
    segment.length === 1 && candidate.includes(segment[0]) ? [index] : [],
  );
  if (matchingStubIndices.length > 0) {
    const insertionIndex = matchingStubIndices[0];
    track.segments = track.segments.filter(
      (_segment, index) => !matchingStubIndices.includes(index),
    );
    track.segments.splice(insertionIndex, 0, candidate);
    track.active = Math.min(track.active, track.segments.length - 1);
    return null;
  }

  if (track.segments.length < 2) {
    track.segments.push(candidate);
    return null;
  }
  if (isDraftSwitch(track)) {
    const sharingEntry = entrySide
      ? track.segments.flatMap((segment, index) =>
          segment.includes(entrySide) ? [index] : [],
        )
      : [];
    const replacementIndex =
      sharingEntry.length === 1 ? sharingEntry[0] : track.active;
    track.segments[replacementIndex] = candidate;
    return null;
  }
  return "A track tile can hold at most two routes.";
}

export function drawDraftPath(
  puzzle: Puzzle,
  baseTracks: DraftTrackCell[],
  rawPath: Point[],
): DraftEditResult {
  const base = normalizeDraftTracks(puzzle, baseTracks);
  const { path, error } = normalizedPath(puzzle, rawPath);

  const working = new Map(
    cloneTracks(base).map((track) => [pointKey(track), track]),
  );
  for (let index = 0; index < path.length; index += 1) {
    const point = path[index];
    if (isFixedPiece(puzzle, point)) continue;
    const candidate = candidateAt(path, index);
    if (!candidate) continue;
    const key = pointKey(point);
    const track = working.get(key) ?? {
      ...point,
      segments: [],
      active: 0,
    };
    const previous = path[index - 1];
    const entrySide = previous
      ? directionBetween(point, previous)
      : null;
    const addError = addSegment(track, candidate, entrySide);
    if (addError) {
      const validPrefix = drawDraftPath(
        puzzle,
        base,
        path.slice(0, index),
      );
      return {
        ...validPrefix,
        error: validPrefix.error ?? addError,
      };
    }
    working.set(key, track);
  }

  const tracks = sortTracks([...working.values()]);
  return {
    tracks,
    changed: JSON.stringify(tracks) !== JSON.stringify(base),
    error,
  };
}

export function eraseDraftCell(
  puzzle: Puzzle,
  baseTracks: DraftTrackCell[],
  point: Point,
): DraftEditResult {
  const base = normalizeDraftTracks(puzzle, baseTracks);
  const tracks = base.filter((track) => !sameCoordinate(track, point));
  return { tracks, changed: tracks.length !== base.length };
}

export function eraseDraftCells(
  puzzle: Puzzle,
  baseTracks: DraftTrackCell[],
  points: Point[],
): DraftEditResult {
  const base = normalizeDraftTracks(puzzle, baseTracks);
  const erasedKeys = new Set(
    points
      .filter((point) => isInside(puzzle, point))
      .map((point) => pointKey(point)),
  );
  const tracks = base.filter(
    (track) => !erasedKeys.has(pointKey(track)),
  );
  return { tracks, changed: tracks.length !== base.length };
}

function sameCoordinate(left: Point, right: Point): boolean {
  return left.x === right.x && left.y === right.y;
}

export function eraseDraftPath(
  puzzle: Puzzle,
  baseTracks: DraftTrackCell[],
  rawPath: Point[],
): DraftEditResult {
  const base = normalizeDraftTracks(puzzle, baseTracks);
  const { path, error } = normalizedPath(puzzle, rawPath);
  if (error) return { tracks: base, changed: false, error };
  if (path.length === 1) return eraseDraftCell(puzzle, base, path[0]);

  const working = new Map(
    cloneTracks(base).map((track) => [pointKey(track), track]),
  );
  for (let index = 0; index < path.length; index += 1) {
    const point = path[index];
    const track = working.get(pointKey(point));
    if (!track) continue;
    const candidate = candidateAt(path, index);
    if (!candidate) continue;
    const matchingIndices = track.segments.flatMap((segment, segmentIndex) => {
      const matches =
        candidate.length === 2
          ? segmentKey(segment) === segmentKey(candidate)
          : segment.includes(candidate[0]);
      return matches ? [segmentIndex] : [];
    });
    if (matchingIndices.length !== 1) continue;
    const removedIndex = matchingIndices[0];
    track.segments.splice(removedIndex, 1);
    if (track.segments.length === 0) {
      working.delete(pointKey(point));
    } else {
      if (track.active > removedIndex) track.active -= 1;
      track.active = Math.min(track.active, track.segments.length - 1);
    }
  }

  const tracks = sortTracks([...working.values()]);
  return {
    tracks,
    changed: JSON.stringify(tracks) !== JSON.stringify(base),
  };
}

export function cycleDraftSwitch(
  puzzle: Puzzle,
  baseTracks: DraftTrackCell[],
  point: Point,
): DraftEditResult & { active?: number } {
  const tracks = cloneTracks(normalizeDraftTracks(puzzle, baseTracks));
  const track = draftTrackAt(tracks, point);
  if (!track || !isDraftSwitch(track)) {
    return { tracks, changed: false };
  }
  track.active = (track.active + 1) % track.segments.length;
  return { tracks, changed: true, active: track.active };
}

export function rotateDraftPassiveDoubleTrack(
  puzzle: Puzzle,
  baseTracks: DraftTrackCell[],
  point: Point,
): DraftEditResult {
  const tracks = cloneTracks(normalizeDraftTracks(puzzle, baseTracks));
  const track = draftTrackAt(tracks, point);
  if (!track || !isDraftPassiveDoubleTrack(track) || isDraftCrossing(track)) {
    return { tracks, changed: false };
  }

  const clockwiseSide: Record<Side, Side> = {
    top: "right",
    right: "bottom",
    bottom: "left",
    left: "top",
  };
  track.segments = track.segments
    .map((segment) =>
      canonicalSegment(
        clockwiseSide[segment[0]],
        clockwiseSide[segment[1] as Side],
      ),
    )
    .sort(
      (left, right) =>
        SIDE_RANK[left[0]] - SIDE_RANK[right[0]] ||
        SIDE_RANK[left[1]] - SIDE_RANK[right[1]],
    );

  return { tracks, changed: true };
}

export function legacyEdgesToDraftTracks(
  puzzle: Puzzle,
  value: unknown,
): DraftTrackCell[] {
  if (!Array.isArray(value)) return [];
  const sidesByCell = new Map<string, { point: Point; sides: Side[] }>();

  for (const candidate of value) {
    if (typeof candidate !== "string") continue;
    const decoded = decodeEdge(puzzle, candidate);
    if (
      !decoded ||
      !isAllowedFixedConnection(puzzle, decoded[0], decoded[1])
    ) {
      continue;
    }
    for (const [point, neighbor] of [
      [decoded[0], decoded[1]],
      [decoded[1], decoded[0]],
    ] as Array<[Point, Point]>) {
      if (isFixedPiece(puzzle, point)) continue;
      const side = directionBetween(point, neighbor);
      if (!side) continue;
      const entry = sidesByCell.get(pointKey(point)) ?? {
        point,
        sides: [],
      };
      if (!entry.sides.includes(side)) entry.sides.push(side);
      sidesByCell.set(pointKey(point), entry);
    }
  }

  return normalizeDraftTracks(
    puzzle,
    [...sidesByCell.values()].map(({ point, sides }) => ({
      ...point,
      segments:
        sides.length >= 2
          ? [canonicalSegment(sides[0], sides[1])]
          : ([[sides[0]]] as DraftTrackSegment[]),
      active: 0,
    })),
  );
}

function connectedReciprocally(
  puzzle: Puzzle,
  byCell: Map<string, DraftTrackCell>,
  point: Point,
  side: Side,
): boolean {
  const neighbor = move(point, side);
  if (!isInside(puzzle, neighbor)) return false;
  if (isFixedPiece(puzzle, neighbor)) {
    return isAllowedFixedConnection(puzzle, point, neighbor);
  }
  return Boolean(
    byCell
      .get(pointKey(neighbor))
      ?.segments.some((segment) => segment.includes(sideOpposite(side))),
  );
}

export function draftTracksToSolution(
  puzzle: Puzzle,
  value: DraftTrackCell[],
): {
  solution: Solution;
  incompleteCells: Point[];
} {
  const tracks = normalizeDraftTracks(puzzle, value);
  const byCell = new Map(tracks.map((track) => [pointKey(track), track]));
  const incomplete = new Map<string, Point>();
  const completeTracks: TrackCell[] = [];

  for (const track of tracks) {
    const complete = track.segments.every((segment) => segment.length === 2);
    const reciprocal =
      complete &&
      track.segments.every((segment) =>
        segment.every((side) =>
          connectedReciprocally(puzzle, byCell, track, side),
        ),
      );
    if (!complete || !reciprocal) {
      incomplete.set(pointKey(track), { x: track.x, y: track.y });
    }
    if (complete) {
      completeTracks.push({
        x: track.x,
        y: track.y,
        segments: track.segments
          .filter(
            (segment): segment is [Side, Side] => segment.length === 2,
          )
          .map((segment) => canonicalSegment(segment[0], segment[1])),
        active: Math.min(track.active, track.segments.length - 1),
      });
    }
  }

  for (const piece of puzzle.pieces) {
    const sides =
      piece.kind === "outlet"
        ? [piece.direction]
        : piece.kind === "goal"
          ? piece.acceptedSides
          : [];
    if (
      sides.length > 0 &&
      !sides.some((side) =>
        connectedReciprocally(puzzle, byCell, piece, side),
      )
    ) {
      incomplete.set(pointKey(piece), { x: piece.x, y: piece.y });
    }
  }

  return {
    solution: {
      schemaVersion: 1,
      ruleset: puzzle.ruleset,
      puzzleId: puzzle.id,
      puzzleHash: puzzle.contentHash,
      tracks: completeTracks,
    },
    incompleteCells: sortPoints([...incomplete.values()]),
  };
}

function sortPoints(points: Point[]): Point[] {
  return points.sort((left, right) => left.y - right.y || left.x - right.x);
}

export function solutionToDraftTracks(
  puzzle: Puzzle,
  value: unknown,
): DraftTrackCell[] {
  if (!isRecord(value)) {
    throw new Error("The file does not contain a solution object.");
  }
  if (value.schemaVersion !== 1) {
    throw new Error("Only schema version 1 solutions are supported.");
  }
  if (value.ruleset !== puzzle.ruleset) {
    throw new Error("That solution uses a different ruleset.");
  }
  if (value.puzzleId !== puzzle.id) {
    throw new Error("That solution belongs to a different puzzle.");
  }
  if (value.puzzleHash !== puzzle.contentHash) {
    throw new Error("That solution belongs to a different puzzle revision.");
  }
  if (!Array.isArray(value.tracks)) {
    throw new Error("The solution is missing its tracks list.");
  }

  const tracks: DraftTrackCell[] = [];
  const cells = new Set<string>();
  for (const candidate of value.tracks) {
    if (
      !isRecord(candidate) ||
      !Number.isInteger(candidate.x) ||
      !Number.isInteger(candidate.y)
    ) {
      throw new Error("A track tile has invalid coordinates.");
    }
    const point = { x: Number(candidate.x), y: Number(candidate.y) };
    if (!isInside(puzzle, point) || isFixedPiece(puzzle, point)) {
      throw new Error("A track tile has invalid coordinates.");
    }
    if (cells.has(pointKey(point))) {
      throw new Error("A track tile appears more than once.");
    }
    cells.add(pointKey(point));
    if (
      !Array.isArray(candidate.segments) ||
      candidate.segments.length < 1 ||
      candidate.segments.length > 2
    ) {
      throw new Error("A track tile must contain one or two segments.");
    }

    const segments = candidate.segments.map((segment) => {
      if (
        !Array.isArray(segment) ||
        segment.length !== 2 ||
        !isSide(segment[0]) ||
        !isSide(segment[1]) ||
        segment[0] === segment[1]
      ) {
        throw new Error("A track segment has invalid sides.");
      }
      const canonical = canonicalSegment(segment[0], segment[1]);
      if (
        canonical[0] !== segment[0] ||
        canonical[1] !== segment[1]
      ) {
        throw new Error("A track segment is not in canonical side order.");
      }
      return canonical;
    });
    if (new Set(segments.map(segmentKey)).size !== segments.length) {
      throw new Error("A track tile repeats the same segment.");
    }
    if (
      !Number.isInteger(candidate.active) ||
      Number(candidate.active) < 0 ||
      Number(candidate.active) >= segments.length
    ) {
      throw new Error("A track tile has an invalid active segment.");
    }
    tracks.push({
      ...point,
      segments,
      active: Number(candidate.active),
    });
  }

  const byCell = new Map(tracks.map((track) => [pointKey(track), track]));
  for (const track of tracks) {
    for (const segment of track.segments) {
      for (const side of segment) {
        if (!connectedReciprocally(puzzle, byCell, track, side)) {
          throw new Error(
            `Track at column ${track.x + 1}, row ${track.y + 1} has a disconnected end.`,
          );
        }
      }
    }
  }

  return sortTracks(tracks);
}

export function describeDraftTrack(track: DraftTrackCell): string {
  if (isDraftCrossing(track)) {
    return "Passive crossing. Double-tap or double-click to rotate; a quarter-turn looks the same.";
  }
  const segmentNames = track.segments.map((segment) =>
    segment
      .map((side) => SIDE_NAMES[side])
      .join(" to "),
  );
  if (isDraftSwitch(track)) {
    return `Switch. Active route ${segmentNames[track.active]}; alternate route ${segmentNames[track.active === 0 ? 1 : 0]}.`;
  }
  if (isDraftPassiveDoubleTrack(track)) {
    return `Two independent routes: ${segmentNames.join(" and ")}. In Draw mode, double-tap, double-click, or press Enter or Space to rotate.`;
  }
  if (track.segments.some((segment) => segment.length === 1)) {
    return `Loose track end toward ${segmentNames.join(" and ")}.`;
  }
  return `Track connects ${segmentNames.join(" and ")}.`;
}
