import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  buildTrainMotionPath,
  edgeKey,
  edgesToSolution,
  fallbackSimulation,
  isAllowedFixedConnection,
  journeysFromWasmEvents,
  normalizeLegacyPuzzleMapImport,
  normalizeWasmResult,
  sampleTrainMotionPath,
  solutionToEdges,
  trackShapeClass,
} from "../app/engine.ts";

const replayPuzzle = {
  schemaVersion: 1,
  id: "starter:replay-test",
  ruleset: "classic@1",
  contentHash: `sha256:${"a".repeat(64)}`,
  title: "Replay test",
  width: 7,
  height: 7,
  pieces: [],
};

test("renders disjoint corner pairs as passive tracks without switch chrome", async () => {
  const [glyphSource, css] = await Promise.all([
    readFile(new URL("../app/TrackGlyph.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);

  assert.match(glyphSource, /isPassiveDoubleTopology\(track\)/);
  assert.match(glyphSource, /isSwitchTopology\(track\)/);
  assert.match(glyphSource, /passiveDouble[\s\S]*?"track-stack-passive"/);
  assert.match(glyphSource, /\{switchTrack && activePath && \(/);
  assert.match(
    css,
    /\.track-stack-passive \.track-segment\s*\{[^}]*opacity:\s*1/s,
  );
});

const queuedBend = [
  {
    kind: "outlet",
    x: 2,
    y: 1,
    direction: "bottom",
    queue: ["blue", "yellow"],
  },
  {
    kind: "goal",
    x: 4,
    y: 5,
    acceptedSides: ["top"],
    required: ["blue", "yellow"],
  },
];

test("normalizes the legacy WASM bridge and fails closed on bad envelopes", () => {
  const puzzleId = "legacy:test:queued-bend";
  const imported = normalizeLegacyPuzzleMapImport(
    puzzleId,
    JSON.stringify({
      ok: true,
      puzzle: {
        schemaVersion: 1,
        id: puzzleId,
        ruleset: "classic@1",
        width: 7,
        height: 7,
        pieces: queuedBend,
      },
      solution: {
        schemaVersion: 1,
        puzzleId,
        tracks: [],
      },
    }),
  );

  assert.equal(imported.puzzle.id, puzzleId);
  assert.deepEqual(
    imported.puzzle.pieces.map(({ kind }) => kind),
    ["outlet", "goal"],
  );
  assert.deepEqual(imported.solution.tracks, []);
  assert.throws(
    () =>
      normalizeLegacyPuzzleMapImport(puzzleId, {
        ok: false,
        error: {
          code: "invalid_map",
          message: "legacy grid is malformed",
        },
      }),
    /legacy grid is malformed/,
  );
  assert.throws(
    () =>
      normalizeLegacyPuzzleMapImport(puzzleId, {
        ok: true,
        puzzle: {
          ...imported.puzzle,
          pieces: [
            imported.puzzle.pieces[0],
            imported.puzzle.pieces[0],
          ],
        },
        solution: imported.solution,
      }),
    /without a start or goal|two pieces in one cell/,
  );
});

test("maps every two-ended track to a stable straight or curve class", () => {
  const shapes = new Map([
    [["top", "bottom"], "track-top-bottom"],
    [["bottom", "top"], "track-top-bottom"],
    [["left", "right"], "track-left-right"],
    [["right", "left"], "track-left-right"],
    [["left", "top"], "track-left-top"],
    [["top", "left"], "track-left-top"],
    [["top", "right"], "track-top-right"],
    [["right", "top"], "track-top-right"],
    [["left", "bottom"], "track-left-bottom"],
    [["bottom", "left"], "track-left-bottom"],
    [["bottom", "right"], "track-bottom-right"],
    [["right", "bottom"], "track-bottom-right"],
  ]);

  for (const [sides, expected] of shapes) {
    assert.equal(trackShapeClass(sides), expected, sides.join(" → "));
  }
});

test("keeps empty and one-ended draft tracks explicit", () => {
  assert.equal(trackShapeClass([]), "");
  assert.equal(trackShapeClass(["top"]), "track-top");
  assert.equal(trackShapeClass(["right"]), "track-right");
  assert.equal(trackShapeClass(["bottom"]), "track-bottom");
  assert.equal(trackShapeClass(["left"]), "track-left");
});

test("rounds a train route through the same quarter circle as a curved tile", () => {
  const motionPath = buildTrainMotionPath([
    { x: 0, y: 1 },
    { x: 1, y: 1 },
    { x: 1, y: 0 },
  ]);
  const midpoint = sampleTrainMotionPath(motionPath, 0.5);
  const curveOffset = Math.SQRT1_2 * 0.5;

  assert.equal(
    motionPath.segments.some((segment) => segment.kind === "arc"),
    true,
  );
  assert.ok(Math.abs(midpoint.x - (1 + curveOffset)) < 1e-10);
  assert.ok(Math.abs(midpoint.y - (1 + curveOffset)) < 1e-10);
  assert.notDeepEqual(midpoint, { x: 1.5, y: 1.5 });
});

test("keeps straight train routes straight and samples their endpoints", () => {
  const motionPath = buildTrainMotionPath([
    { x: 0, y: 2 },
    { x: 1, y: 2 },
    { x: 2, y: 2 },
  ]);

  assert.deepEqual(sampleTrainMotionPath(motionPath, 0), { x: 0.5, y: 2.5 });
  assert.deepEqual(sampleTrainMotionPath(motionPath, 0.5), { x: 1.5, y: 2.5 });
  assert.deepEqual(sampleTrainMotionPath(motionPath, 1), { x: 2.5, y: 2.5 });
});

test("reconstructs canonical movement and mid-route color changes from WASM events", () => {
  const events = [
    {
      tick: 1,
      kind: "emitted",
      trainId: 7,
      x: 1,
      y: 3,
      color: "red",
    },
    {
      tick: 1,
      kind: "moved",
      trainId: 7,
      fromX: 1,
      fromY: 3,
      toX: 2,
      toY: 3,
      color: "red",
    },
    {
      tick: 2,
      kind: "moved",
      trainId: 7,
      fromX: 2,
      fromY: 3,
      toX: 3,
      toY: 3,
      color: "red",
    },
    {
      tick: 3,
      kind: "moved",
      trainId: 7,
      fromX: 3,
      fromY: 3,
      toX: 4,
      toY: 3,
      color: "purple",
    },
    {
      tick: 4,
      kind: "moved",
      trainId: 7,
      fromX: 4,
      fromY: 3,
      toX: 5,
      toY: 3,
      color: "purple",
    },
    {
      tick: 5,
      kind: "delivered",
      trainId: 7,
      x: 5,
      y: 3,
      color: "purple",
    },
  ];

  assert.deepEqual(journeysFromWasmEvents(replayPuzzle, events), [
    {
      id: "train-7",
      color: "red",
      finalColor: "purple",
      colorChanges: [
        { pathIndex: 0, color: "red" },
        { pathIndex: 2, color: "purple" },
      ],
      emittedTick: 1,
      path: [
        { x: 1, y: 3 },
        { x: 2, y: 3 },
        { x: 3, y: 3 },
        { x: 4, y: 3 },
        { x: 5, y: 3 },
      ],
      destination: { x: 5, y: 3 },
      startDirection: "right",
    },
  ]);
});

test("keeps both journeys through a merge and continues the survivor", () => {
  const events = [
    {
      tick: 1,
      kind: "emitted",
      trainId: 1,
      x: 1,
      y: 3,
      color: "red",
    },
    {
      tick: 1,
      kind: "emitted",
      trainId: 2,
      x: 3,
      y: 1,
      color: "blue",
    },
    {
      tick: 1,
      kind: "moved",
      trainId: 1,
      fromX: 1,
      fromY: 3,
      toX: 2,
      toY: 3,
      color: "red",
    },
    {
      tick: 1,
      kind: "moved",
      trainId: 2,
      fromX: 3,
      fromY: 1,
      toX: 3,
      toY: 2,
      color: "blue",
    },
    {
      tick: 2,
      kind: "moved",
      trainId: 1,
      fromX: 2,
      fromY: 3,
      toX: 3,
      toY: 3,
      color: "red",
    },
    {
      tick: 2,
      kind: "moved",
      trainId: 2,
      fromX: 3,
      fromY: 2,
      toX: 3,
      toY: 3,
      color: "blue",
    },
    {
      tick: 3,
      kind: "moved",
      trainId: 1,
      fromX: 3,
      fromY: 3,
      toX: 4,
      toY: 3,
      color: "red",
    },
    {
      tick: 3,
      kind: "moved",
      trainId: 2,
      fromX: 3,
      fromY: 3,
      toX: 4,
      toY: 3,
      color: "blue",
    },
    {
      tick: 3,
      kind: "mixed",
      trainId: 1,
      trainIds: [1, 2],
      x: 4,
      y: 3,
      color: "purple",
    },
    {
      tick: 4,
      kind: "moved",
      trainId: 1,
      fromX: 4,
      fromY: 3,
      toX: 5,
      toY: 3,
      color: "purple",
    },
    {
      tick: 5,
      kind: "delivered",
      trainId: 1,
      x: 5,
      y: 3,
      color: "purple",
    },
  ];

  const journeys = journeysFromWasmEvents(replayPuzzle, events);
  assert.deepEqual(
    journeys.map((journey) => ({
      id: journey.id,
      path: journey.path,
      consumed: journey.consumed,
      finalColor: journey.finalColor,
      destination: journey.destination,
      colorChanges: journey.colorChanges,
    })),
    [
      {
        id: "train-1",
        path: [
          { x: 1, y: 3 },
          { x: 2, y: 3 },
          { x: 3, y: 3 },
          { x: 4, y: 3 },
          { x: 5, y: 3 },
        ],
        consumed: undefined,
        finalColor: "purple",
        destination: { x: 5, y: 3 },
        colorChanges: [
          { pathIndex: 0, color: "red" },
          { pathIndex: 3, color: "purple" },
        ],
      },
      {
        id: "train-2",
        path: [
          { x: 3, y: 1 },
          { x: 3, y: 2 },
          { x: 3, y: 3 },
          { x: 4, y: 3 },
        ],
        consumed: true,
        finalColor: "blue",
        destination: undefined,
        colorChanges: [{ pathIndex: 0, color: "blue" }],
      },
    ],
  );

  const plan = normalizeWasmResult(
    replayPuzzle,
    {
      status: "solved",
      ticks: 5,
      trackCount: 4,
      doubleTrackCount: 1,
      events,
    },
    fallbackSimulation(replayPuzzle, []),
  );
  assert.deepEqual(plan.mergeCues, [
    {
      tick: 3,
      x: 4,
      y: 3,
      color: "purple",
      trainCount: 2,
    },
  ]);

  const crossingOnlyEvents = events.map((event) =>
    event.kind === "mixed"
      ? { ...event, trainIds: undefined }
      : event,
  );
  const crossingOnlyPlan = normalizeWasmResult(
    replayPuzzle,
    {
      status: "solved",
      ticks: 5,
      trackCount: 4,
      doubleTrackCount: 1,
      events: crossingOnlyEvents,
    },
    fallbackSimulation(replayPuzzle, []),
  );
  assert.deepEqual(
    crossingOnlyPlan.mergeCues,
    [],
    "a mixed-color event without multiple train IDs is not a merge",
  );
});

test("derives fixed connections and solution IDs from the selected puzzle", () => {
  const puzzle = {
    schemaVersion: 1,
    id: "starter:dynamic-test",
    ruleset: "classic@1",
    contentHash: `sha256:${"0".repeat(64)}`,
    title: "Dynamic test",
    width: 7,
    height: 7,
    pieces: queuedBend,
  };

  assert.equal(
    isAllowedFixedConnection(puzzle, { x: 2, y: 1 }, { x: 2, y: 2 }),
    true,
  );
  assert.equal(
    isAllowedFixedConnection(puzzle, { x: 2, y: 1 }, { x: 3, y: 1 }),
    false,
  );
  assert.equal(
    isAllowedFixedConnection(puzzle, { x: 4, y: 4 }, { x: 4, y: 5 }),
    true,
  );

  const edges = [
    edgeKey({ x: 2, y: 1 }, { x: 2, y: 2 }),
    edgeKey({ x: 2, y: 2 }, { x: 2, y: 3 }),
    edgeKey({ x: 2, y: 3 }, { x: 3, y: 3 }),
    edgeKey({ x: 3, y: 3 }, { x: 4, y: 3 }),
    edgeKey({ x: 4, y: 3 }, { x: 4, y: 4 }),
    edgeKey({ x: 4, y: 4 }, { x: 4, y: 5 }),
  ].sort();
  const { solution, incompleteCells } = edgesToSolution(puzzle, edges);

  assert.equal(solution.puzzleId, puzzle.id);
  assert.equal(solution.puzzleHash, puzzle.contentHash);
  assert.equal(solution.ruleset, puzzle.ruleset);
  assert.deepEqual(incompleteCells, []);
  assert.deepEqual(solutionToEdges(puzzle, solution), edges);
  assert.throws(
    () =>
      solutionToEdges(puzzle, {
        ...solution,
        puzzleHash: `sha256:${"f".repeat(64)}`,
      }),
    /different puzzle revision/,
  );
});

test("derives painter and splitter ports from their canonical piece data", () => {
  const puzzle = {
    schemaVersion: 1,
    id: "starter:fixed-route-pieces",
    ruleset: "classic@1",
    contentHash: `sha256:${"9".repeat(64)}`,
    title: "Fixed route pieces",
    width: 7,
    height: 7,
    pieces: [
      {
        kind: "painter",
        x: 2,
        y: 3,
        segment: ["left", "right"],
        color: "blue",
      },
      {
        kind: "splitter",
        x: 4,
        y: 3,
        inputSide: "bottom",
      },
    ],
  };

  assert.equal(
    isAllowedFixedConnection(puzzle, { x: 1, y: 3 }, { x: 2, y: 3 }),
    true,
  );
  assert.equal(
    isAllowedFixedConnection(puzzle, { x: 2, y: 3 }, { x: 3, y: 3 }),
    true,
  );
  assert.equal(
    isAllowedFixedConnection(puzzle, { x: 2, y: 2 }, { x: 2, y: 3 }),
    false,
  );
  assert.equal(
    isAllowedFixedConnection(puzzle, { x: 4, y: 4 }, { x: 4, y: 3 }),
    true,
  );
  assert.equal(
    isAllowedFixedConnection(puzzle, { x: 3, y: 3 }, { x: 4, y: 3 }),
    true,
  );
  assert.equal(
    isAllowedFixedConnection(puzzle, { x: 4, y: 3 }, { x: 5, y: 3 }),
    true,
  );
  assert.equal(
    isAllowedFixedConnection(puzzle, { x: 4, y: 2 }, { x: 4, y: 3 }),
    false,
  );
});

test("reconstructs painter color changes and both splitter branches", () => {
  const events = [
    {
      tick: 1,
      kind: "emitted",
      trainId: 1,
      x: 1,
      y: 3,
      color: "orange",
    },
    {
      tick: 1,
      kind: "moved",
      trainId: 1,
      fromX: 1,
      fromY: 3,
      toX: 2,
      toY: 3,
      color: "orange",
    },
    {
      tick: 2,
      kind: "painted",
      trainId: 1,
      x: 2,
      y: 3,
      color: "purple",
      colors: ["orange", "purple"],
    },
    {
      tick: 2,
      kind: "moved",
      trainId: 1,
      fromX: 2,
      fromY: 3,
      toX: 3,
      toY: 3,
      color: "purple",
    },
    {
      tick: 3,
      kind: "split",
      trainId: 1,
      x: 3,
      y: 3,
      colors: ["blue", "red"],
    },
    {
      tick: 3,
      kind: "moved",
      trainId: 1,
      fromX: 3,
      fromY: 3,
      toX: 2,
      toY: 3,
      color: "blue",
    },
    {
      tick: 3,
      kind: "moved",
      trainId: 2,
      fromX: 3,
      fromY: 3,
      toX: 4,
      toY: 3,
      color: "red",
    },
    {
      tick: 4,
      kind: "delivered",
      trainId: 1,
      x: 2,
      y: 3,
      color: "blue",
    },
    {
      tick: 4,
      kind: "delivered",
      trainId: 2,
      x: 4,
      y: 3,
      color: "red",
    },
  ];

  assert.deepEqual(journeysFromWasmEvents(replayPuzzle, events), [
    {
      id: "train-1",
      color: "orange",
      consumed: true,
      finalColor: "purple",
      colorChanges: [
        { pathIndex: 0, color: "orange" },
        { pathIndex: 1, color: "purple" },
      ],
      emittedTick: 1,
      path: [
        { x: 1, y: 3 },
        { x: 2, y: 3 },
        { x: 3, y: 3 },
      ],
      destination: undefined,
      startDirection: "right",
    },
    {
      id: "train-1-split-3-0",
      color: "blue",
      finalColor: "blue",
      colorChanges: [{ pathIndex: 0, color: "blue" }],
      emittedTick: 3,
      path: [
        { x: 3, y: 3 },
        { x: 2, y: 3 },
      ],
      destination: { x: 2, y: 3 },
      startDirection: "left",
    },
    {
      id: "train-2-split-3-1",
      color: "red",
      finalColor: "red",
      colorChanges: [{ pathIndex: 0, color: "red" }],
      emittedTick: 3,
      path: [
        { x: 3, y: 3 },
        { x: 4, y: 3 },
      ],
      destination: { x: 4, y: 3 },
      startDirection: "right",
    },
  ]);
});

test("fails closed when the TypeScript fallback sees advanced route pieces", () => {
  const puzzle = {
    schemaVersion: 1,
    id: "starter:advanced-fallback",
    ruleset: "classic@1",
    contentHash: `sha256:${"8".repeat(64)}`,
    title: "Advanced fallback",
    width: 7,
    height: 7,
    pieces: [
      {
        kind: "outlet",
        x: 1,
        y: 3,
        direction: "right",
        queue: ["red"],
      },
      {
        kind: "painter",
        x: 3,
        y: 3,
        segment: ["left", "right"],
        color: "blue",
      },
      {
        kind: "goal",
        x: 5,
        y: 3,
        acceptedSides: ["left"],
        required: ["blue"],
      },
    ],
  };
  const tracks = [
    {
      x: 2,
      y: 3,
      segments: [["left", "right"]],
      active: 0,
    },
    {
      x: 4,
      y: 3,
      segments: [["left", "right"]],
      active: 0,
    },
  ];

  const plan = fallbackSimulation(puzzle, tracks);
  assert.equal(plan.status, "invalid");
  assert.equal(plan.engineKind, "typescript");
  assert.equal(plan.trackCount, 2);
  assert.deepEqual(plan.journeys, []);
  assert.match(plan.message, /require the full Trainyard engine/i);

  const mergingPlan = fallbackSimulation(
    {
      ...puzzle,
      id: "starter:merge-fallback",
      tags: ["starter", "merging"],
      pieces: puzzle.pieces.filter(({ kind }) => kind !== "painter"),
    },
    tracks,
  );
  assert.equal(mergingPlan.status, "invalid");
  assert.deepEqual(mergingPlan.journeys, []);
  assert.match(mergingPlan.message, /Combiner puzzles require the full/i);

  const wasmPlan = normalizeWasmResult(
    puzzle,
    {
      status: "solved",
      ticks: 4,
      trackCount: 2,
      doubleTrackCount: 0,
      events: [
        {
          tick: 1,
          kind: "emitted",
          trainId: 1,
          x: 1,
          y: 3,
          color: "red",
        },
        {
          tick: 1,
          kind: "moved",
          trainId: 1,
          fromX: 1,
          fromY: 3,
          toX: 2,
          toY: 3,
          color: "red",
        },
        {
          tick: 2,
          kind: "moved",
          trainId: 1,
          fromX: 2,
          fromY: 3,
          toX: 3,
          toY: 3,
          color: "red",
        },
        {
          tick: 3,
          kind: "painted",
          trainId: 1,
          x: 3,
          y: 3,
          color: "blue",
        },
        {
          tick: 3,
          kind: "moved",
          trainId: 1,
          fromX: 3,
          fromY: 3,
          toX: 4,
          toY: 3,
          color: "blue",
        },
        {
          tick: 4,
          kind: "moved",
          trainId: 1,
          fromX: 4,
          fromY: 3,
          toX: 5,
          toY: 3,
          color: "blue",
        },
        {
          tick: 5,
          kind: "delivered",
          trainId: 1,
          x: 5,
          y: 3,
          color: "blue",
        },
      ],
    },
    plan,
  );
  assert.equal(wasmPlan.status, "solved");
  assert.equal(wasmPlan.engineKind, "wasm");
  assert.equal(wasmPlan.message, "Advanced fallback complete.");
  assert.equal(wasmPlan.journeys[0].finalColor, "blue");
});

test("plans separate colored journeys for multiple outlets and goals", () => {
  const puzzle = {
    schemaVersion: 1,
    id: "starter:multi-test",
    ruleset: "classic@1",
    contentHash: `sha256:${"1".repeat(64)}`,
    title: "Multi test",
    width: 7,
    height: 7,
    pieces: [
      {
        kind: "outlet",
        x: 1,
        y: 1,
        direction: "right",
        queue: ["red"],
      },
      {
        kind: "outlet",
        x: 1,
        y: 5,
        direction: "right",
        queue: ["blue"],
      },
      {
        kind: "goal",
        x: 5,
        y: 1,
        acceptedSides: ["left"],
        required: ["red"],
      },
      {
        kind: "goal",
        x: 5,
        y: 5,
        acceptedSides: ["left"],
        required: ["blue"],
      },
    ],
  };
  const edges = [1, 5].flatMap((y) =>
    [1, 2, 3, 4].map((x) =>
      edgeKey({ x, y }, { x: x + 1, y }),
    ),
  );
  const plan = fallbackSimulation(puzzle, edges);

  assert.equal(plan.status, "solved");
  assert.deepEqual(
    plan.journeys.map(({ color, destination }) => ({ color, destination })),
    [
      { color: "red", destination: { x: 5, y: 1 } },
      { color: "blue", destination: { x: 5, y: 5 } },
    ],
  );
});

test("queues colored trains in emission order and fills one goal completely", () => {
  const puzzle = {
    schemaVersion: 1,
    id: "starter:queue-test",
    ruleset: "classic@1",
    contentHash: `sha256:${"2".repeat(64)}`,
    title: "Queue test",
    width: 7,
    height: 7,
    pieces: [
      {
        kind: "outlet",
        x: 1,
        y: 3,
        direction: "right",
        queue: ["red", "blue", "yellow"],
      },
      {
        kind: "goal",
        x: 5,
        y: 3,
        acceptedSides: ["left"],
        required: ["red", "blue", "yellow"],
      },
    ],
  };
  const edges = [1, 2, 3, 4].map((x) =>
    edgeKey({ x, y: 3 }, { x: x + 1, y: 3 }),
  );
  const plan = fallbackSimulation(puzzle, edges);

  assert.equal(plan.status, "solved");
  assert.deepEqual(
    plan.journeys.map(({ id, color, emittedTick, destination }) => ({
      id,
      color,
      emittedTick,
      destination,
    })),
    [
      {
        id: "1,3:0",
        color: "red",
        emittedTick: 1,
        destination: { x: 5, y: 3 },
      },
      {
        id: "1,3:1",
        color: "blue",
        emittedTick: 2,
        destination: { x: 5, y: 3 },
      },
      {
        id: "1,3:2",
        color: "yellow",
        emittedTick: 3,
        destination: { x: 5, y: 3 },
      },
    ],
  );
});

test("blocks drawing and fallback simulation through rock cells", () => {
  const puzzle = {
    schemaVersion: 1,
    id: "starter:rock-test",
    ruleset: "classic@1",
    contentHash: `sha256:${"3".repeat(64)}`,
    title: "Rock test",
    width: 7,
    height: 7,
    pieces: [
      {
        kind: "outlet",
        x: 1,
        y: 3,
        direction: "right",
        queue: ["red"],
      },
      { kind: "rock", x: 3, y: 3 },
      {
        kind: "goal",
        x: 5,
        y: 3,
        acceptedSides: ["left"],
        required: ["red"],
      },
    ],
  };
  const edges = [1, 2, 3, 4].map((x) =>
    edgeKey({ x, y: 3 }, { x: x + 1, y: 3 }),
  );

  assert.equal(
    isAllowedFixedConnection(puzzle, { x: 2, y: 3 }, { x: 3, y: 3 }),
    false,
  );
  const plan = fallbackSimulation(puzzle, edges);
  assert.equal(plan.status, "crashed");
  assert.match(plan.message, /crashed into a rock/i);
  assert.deepEqual(plan.journeys[0].path.at(-1), { x: 3, y: 3 });

  assert.throws(
    () =>
      solutionToEdges(puzzle, {
        schemaVersion: 1,
        ruleset: "classic@1",
        puzzleId: puzzle.id,
        puzzleHash: puzzle.contentHash,
        tracks: [
          {
            x: 2,
            y: 3,
            segments: [["left", "right"]],
            active: 0,
          },
        ],
      }),
    /track points into a blocked fixed piece/i,
  );
});
