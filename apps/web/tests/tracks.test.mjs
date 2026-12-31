import assert from "node:assert/strict";
import test from "node:test";

import { edgeKey, fallbackSimulation } from "../app/engine.ts";
import {
  appendDraftPathPoint,
  cycleDraftSwitch,
  describeDraftTrack,
  draftTrackAt,
  draftTracksToSolution,
  drawDraftPath,
  eraseDraftCells,
  eraseDraftPath,
  isDraftCrossing,
  isDraftPassiveDoubleTrack,
  isDraftSwitch,
  legacyEdgesToDraftTracks,
  rotateDraftPassiveDoubleTrack,
  solutionToDraftTracks,
} from "../app/tracks.ts";

function puzzle(pieces, id = "starter:track-state-test") {
  return {
    schemaVersion: 1,
    id,
    ruleset: "classic@1",
    contentHash: `sha256:${"c".repeat(64)}`,
    title: "Track state test",
    width: 7,
    height: 7,
    pieces,
  };
}

const crossingPuzzle = puzzle([
  {
    kind: "outlet",
    x: 1,
    y: 3,
    direction: "right",
    queue: ["red"],
  },
  {
    kind: "outlet",
    x: 3,
    y: 1,
    direction: "bottom",
    queue: ["red"],
  },
  {
    kind: "goal",
    x: 5,
    y: 3,
    acceptedSides: ["left"],
    required: ["red"],
  },
  {
    kind: "goal",
    x: 3,
    y: 5,
    acceptedSides: ["top"],
    required: ["red"],
  },
]);

const junctionPuzzle = puzzle(
  [
    {
      kind: "outlet",
      x: 1,
      y: 3,
      direction: "right",
      queue: ["red", "red"],
    },
    {
      kind: "goal",
      x: 3,
      y: 1,
      acceptedSides: ["bottom"],
      required: ["red"],
    },
    {
      kind: "goal",
      x: 3,
      y: 5,
      acceptedSides: ["top"],
      required: ["red"],
    },
  ],
  "starter:junction-state-test",
);

const combinerPuzzle = {
  ...puzzle(
    [
      {
        kind: "outlet",
        x: 1,
        y: 2,
        direction: "right",
        queue: ["red"],
      },
      {
        kind: "outlet",
        x: 1,
        y: 4,
        direction: "right",
        queue: ["red"],
      },
      {
        kind: "goal",
        x: 5,
        y: 3,
        acceptedSides: ["left"],
        required: ["red"],
      },
    ],
    "starter:combiner-keyboard-test",
  ),
  tags: ["starter", "merging"],
};

test("classifies every complete double route by shared endpoint topology", () => {
  const completeSegments = [
    ["left", "top"],
    ["top", "bottom"],
    ["top", "right"],
    ["left", "bottom"],
    ["left", "right"],
    ["bottom", "right"],
  ];
  let passiveCount = 0;
  let switchCount = 0;

  for (let first = 0; first < completeSegments.length; first += 1) {
    for (
      let second = first + 1;
      second < completeSegments.length;
      second += 1
    ) {
      const segments = [
        completeSegments[first],
        completeSegments[second],
      ];
      const sharedSides = segments[0].filter((side) =>
        segments[1].includes(side),
      ).length;
      const track = { x: 3, y: 3, segments, active: 0 };
      const expectedSwitch = sharedSides === 1;
      const expectedPassive = sharedSides === 0;

      assert.equal(isDraftSwitch(track), expectedSwitch);
      assert.equal(isDraftPassiveDoubleTrack(track), expectedPassive);

      const cycled = cycleDraftSwitch(
        puzzle([]),
        [track],
        { x: 3, y: 3 },
      );
      assert.equal(cycled.changed, expectedSwitch);
      assert.equal(cycled.active, expectedSwitch ? 1 : undefined);

      switchCount += Number(expectedSwitch);
      passiveCount += Number(expectedPassive);
    }
  }

  assert.equal(switchCount, 12);
  assert.equal(passiveCount, 3);
});

test("opposite corner routes are passive and never cycle", () => {
  const oppositeCornerPairs = [
    [
      ["left", "top"],
      ["bottom", "right"],
    ],
    [
      ["top", "right"],
      ["left", "bottom"],
    ],
  ];

  for (const segments of oppositeCornerPairs) {
    const track = { x: 3, y: 3, segments, active: 0 };
    assert.equal(isDraftCrossing(track), false);
    assert.equal(isDraftPassiveDoubleTrack(track), true);
    assert.equal(isDraftSwitch(track), false);
    assert.match(describeDraftTrack(track), /^Two independent routes:/);
    assert.deepEqual(
      cycleDraftSwitch(puzzle([]), [track], { x: 3, y: 3 }),
      { tracks: [track], changed: false },
    );
  }
});

test("quarter-turn rotation toggles passive corner pairings without switch state", () => {
  const testPuzzle = puzzle([]);
  const point = { x: 3, y: 3 };
  const first = {
    ...point,
    segments: [
      ["left", "top"],
      ["bottom", "right"],
    ],
    active: 1,
  };

  const rotated = rotateDraftPassiveDoubleTrack(
    testPuzzle,
    [first],
    point,
  );
  assert.equal(rotated.changed, true);
  assert.deepEqual(rotated.tracks, [
    {
      ...point,
      segments: [
        ["left", "bottom"],
        ["top", "right"],
      ],
      active: 1,
    },
  ]);
  assert.equal(isDraftPassiveDoubleTrack(rotated.tracks[0]), true);
  assert.equal(isDraftSwitch(rotated.tracks[0]), false);
  assert.match(
    describeDraftTrack(rotated.tracks[0]),
    /In Draw mode, double-tap, double-click, or press Enter or Space to rotate\./,
  );

  const restored = rotateDraftPassiveDoubleTrack(
    testPuzzle,
    rotated.tracks,
    point,
  );
  assert.equal(restored.changed, true);
  assert.deepEqual(restored.tracks, [first]);
});

test("quarter-turn rotation leaves a straight passive crossing unchanged", () => {
  const testPuzzle = puzzle([]);
  const point = { x: 3, y: 3 };
  const crossing = {
    ...point,
    segments: [
      ["left", "right"],
      ["top", "bottom"],
    ],
    active: 1,
  };

  assert.deepEqual(
    rotateDraftPassiveDoubleTrack(testPuzzle, [crossing], point),
    { tracks: [crossing], changed: false },
  );
  assert.match(
    describeDraftTrack(crossing),
    /Double-tap or double-click to rotate/,
  );
});

test("quarter-turn rotation never changes a true switch", () => {
  const testPuzzle = puzzle([]);
  const point = { x: 3, y: 3 };
  const track = {
    ...point,
    segments: [
      ["left", "top"],
      ["left", "bottom"],
    ],
    active: 1,
  };

  assert.deepEqual(
    rotateDraftPassiveDoubleTrack(testPuzzle, [track], point),
    { tracks: [track], changed: false },
  );
});

test("draws a canonical passive crossing without losing segment pairing", () => {
  const horizontal = drawDraftPath(crossingPuzzle, [], [
    { x: 1, y: 3 },
    { x: 2, y: 3 },
    { x: 3, y: 3 },
    { x: 4, y: 3 },
    { x: 5, y: 3 },
  ]);
  assert.equal(horizontal.error, undefined);

  const vertical = drawDraftPath(crossingPuzzle, horizontal.tracks, [
    { x: 3, y: 1 },
    { x: 3, y: 2 },
    { x: 3, y: 3 },
    { x: 3, y: 4 },
    { x: 3, y: 5 },
  ]);
  const center = draftTrackAt(vertical.tracks, { x: 3, y: 3 });

  assert.deepEqual(center, {
    x: 3,
    y: 3,
    segments: [
      ["left", "right"],
      ["top", "bottom"],
    ],
    active: 0,
  });
  assert.equal(isDraftCrossing(center), true);
  const { solution, incompleteCells } = draftTracksToSolution(
    crossingPuzzle,
    vertical.tracks,
  );
  assert.deepEqual(incompleteCells, []);
  assert.equal(solution.tracks.length, 5);
  assert.equal(
    solution.tracks.filter(({ segments }) => segments.length === 2).length,
    1,
  );
  assert.equal(
    fallbackSimulation(crossingPuzzle, solution.tracks).status,
    "solved",
  );
});

test("builds a switch from a second branch and preserves the first route as active", () => {
  const upper = drawDraftPath(junctionPuzzle, [], [
    { x: 1, y: 3 },
    { x: 2, y: 3 },
    { x: 3, y: 3 },
    { x: 3, y: 2 },
    { x: 3, y: 1 },
  ]);
  const lower = drawDraftPath(junctionPuzzle, upper.tracks, [
    { x: 1, y: 3 },
    { x: 2, y: 3 },
    { x: 3, y: 3 },
    { x: 3, y: 4 },
    { x: 3, y: 5 },
  ]);
  const center = draftTrackAt(lower.tracks, { x: 3, y: 3 });

  assert.deepEqual(center, {
    x: 3,
    y: 3,
    segments: [
      ["left", "top"],
      ["left", "bottom"],
    ],
    active: 0,
  });
  assert.equal(isDraftSwitch(center), true);

  const cycled = cycleDraftSwitch(
    junctionPuzzle,
    lower.tracks,
    { x: 3, y: 3 },
  );
  assert.equal(cycled.changed, true);
  assert.equal(cycled.active, 1);
  assert.equal(draftTrackAt(cycled.tracks, { x: 3, y: 3 })?.active, 1);
  assert.deepEqual(
    draftTracksToSolution(junctionPuzzle, lower.tracks).incompleteCells,
    [],
  );
  assert.deepEqual(
    fallbackSimulation(
      junctionPuzzle,
      draftTracksToSolution(junctionPuzzle, lower.tracks).solution.tracks,
    ).journeys.map(({ destination }) => destination),
    [
      { x: 3, y: 1 },
      { x: 3, y: 5 },
    ],
  );
});

test("builds a complete combiner one keyboard-sized edge at a time in either order", () => {
  const upper = [
    { x: 1, y: 2 },
    { x: 2, y: 2 },
    { x: 3, y: 2 },
    { x: 3, y: 3 },
    { x: 4, y: 3 },
    { x: 5, y: 3 },
  ];
  const lower = [
    { x: 1, y: 4 },
    { x: 2, y: 4 },
    { x: 3, y: 4 },
    { x: 3, y: 3 },
    { x: 4, y: 3 },
    { x: 5, y: 3 },
  ];
  const drawEdgeRoutes = (routes) => {
    let tracks = [];
    for (const route of routes) {
      for (let index = 1; index < route.length; index += 1) {
        const result = drawDraftPath(combinerPuzzle, tracks, [
          route[index - 1],
          route[index],
        ]);
        assert.equal(result.error, undefined);
        tracks = result.tracks;
      }
    }
    return tracks;
  };

  for (const routes of [
    [upper, lower],
    [lower, upper],
  ]) {
    const tracks = drawEdgeRoutes(routes);
    const center = draftTrackAt(tracks, { x: 3, y: 3 });
    assert.equal(isDraftSwitch(center), true);
    assert.deepEqual(
      new Set(center.segments.map((segment) => segment.join(","))),
      new Set(["top,right", "bottom,right"]),
    );
    assert.deepEqual(
      draftTracksToSolution(combinerPuzzle, tracks).incompleteCells,
      [],
    );
  }
});

test("segment-aware erase leaves the perpendicular route in a crossing", () => {
  const horizontal = drawDraftPath(crossingPuzzle, [], [
    { x: 1, y: 3 },
    { x: 2, y: 3 },
    { x: 3, y: 3 },
    { x: 4, y: 3 },
    { x: 5, y: 3 },
  ]);
  const crossing = drawDraftPath(crossingPuzzle, horizontal.tracks, [
    { x: 3, y: 1 },
    { x: 3, y: 2 },
    { x: 3, y: 3 },
    { x: 3, y: 4 },
    { x: 3, y: 5 },
  ]);
  const erased = eraseDraftPath(crossingPuzzle, crossing.tracks, [
    { x: 2, y: 3 },
    { x: 3, y: 3 },
    { x: 4, y: 3 },
  ]);

  assert.deepEqual(
    draftTrackAt(erased.tracks, { x: 3, y: 3 })?.segments,
    [["top", "bottom"]],
  );
  assert.equal(
    erased.tracks.some((track) => track.x === 3 && track.y === 2),
    true,
  );
});

test("touch erase is a stable tile brush even when the gesture turns", () => {
  const horizontal = drawDraftPath(crossingPuzzle, [], [
    { x: 1, y: 3 },
    { x: 2, y: 3 },
    { x: 3, y: 3 },
    { x: 4, y: 3 },
    { x: 5, y: 3 },
  ]);
  const crossing = drawDraftPath(crossingPuzzle, horizontal.tracks, [
    { x: 3, y: 1 },
    { x: 3, y: 2 },
    { x: 3, y: 3 },
    { x: 3, y: 4 },
    { x: 3, y: 5 },
  ]);
  const brushed = eraseDraftCells(crossingPuzzle, crossing.tracks, [
    { x: 2, y: 3 },
    { x: 3, y: 3 },
    { x: 4, y: 3 },
    { x: 4, y: 2 },
  ]);

  assert.equal(
    brushed.tracks.some(
      ({ x, y }) =>
        (x === 2 && y === 3) ||
        (x === 3 && y === 3) ||
        (x === 4 && y === 3),
    ),
    false,
  );
  assert.equal(
    brushed.tracks.some(({ x, y }) => x === 3 && y === 2),
    true,
    "turning the brush must not restore an earlier erased tile",
  );
});

const elbowPuzzle = puzzle([
  {
    kind: "outlet",
    x: 1,
    y: 3,
    direction: "right",
    queue: ["purple", "orange"],
  },
  {
    kind: "goal",
    x: 4,
    y: 5,
    acceptedSides: ["top"],
    required: ["purple", "orange"],
  },
]);
const elbowPath = [
  { x: 1, y: 3 },
  { x: 2, y: 3 },
  { x: 3, y: 3 },
  { x: 4, y: 3 },
  { x: 4, y: 4 },
  { x: 4, y: 5 },
];
const elbowCells = [
  { x: 2, y: 3, segments: [["left", "right"]] },
  { x: 3, y: 3, segments: [["left", "right"]] },
  { x: 4, y: 3, segments: [["left", "bottom"]] },
  { x: 4, y: 4, segments: [["top", "bottom"]] },
];

test("migrates legacy edge drafts into paired canonical cells", () => {
  const edges = elbowPath.slice(1).map((point, index) =>
    edgeKey(elbowPath[index], point),
  );
  const tracks = legacyEdgesToDraftTracks(elbowPuzzle, edges);

  assert.deepEqual(
    tracks.map(({ x, y, segments }) => ({ x, y, segments })),
    elbowCells,
  );
  assert.deepEqual(
    draftTracksToSolution(elbowPuzzle, tracks).incompleteCells,
    [],
  );
});

test("round-trips double tracks and rejects disconnected or noncanonical imports", () => {
  const horizontal = drawDraftPath(crossingPuzzle, [], [
    { x: 1, y: 3 },
    { x: 2, y: 3 },
    { x: 3, y: 3 },
    { x: 4, y: 3 },
    { x: 5, y: 3 },
  ]);
  const crossing = drawDraftPath(crossingPuzzle, horizontal.tracks, [
    { x: 3, y: 1 },
    { x: 3, y: 2 },
    { x: 3, y: 3 },
    { x: 3, y: 4 },
    { x: 3, y: 5 },
  ]);
  const { solution } = draftTracksToSolution(
    crossingPuzzle,
    crossing.tracks,
  );

  assert.deepEqual(
    solutionToDraftTracks(crossingPuzzle, solution),
    crossing.tracks,
  );

  const reversed = structuredClone(solution);
  reversed.tracks[0].segments[0].reverse();
  assert.throws(
    () => solutionToDraftTracks(crossingPuzzle, reversed),
    /canonical side order/,
  );

  const disconnected = structuredClone(solution);
  disconnected.tracks = disconnected.tracks.filter(
    ({ x, y }) => x !== 4 || y !== 3,
  );
  assert.throws(
    () => solutionToDraftTracks(crossingPuzzle, disconnected),
    /disconnected end/,
  );
});

test("keeps unfinished one-sided draft segments out of runnable solutions", () => {
  const draft = drawDraftPath(elbowPuzzle, [], [
    { x: 1, y: 3 },
    { x: 2, y: 3 },
  ]);
  const converted = draftTracksToSolution(elbowPuzzle, draft.tracks);

  assert.deepEqual(draft.tracks[0].segments, [["left"]]);
  assert.equal(converted.solution.tracks.length, 0);
  assert.ok(converted.incompleteCells.length >= 1);
});

test("recomputes gesture previews from their base and collapses touch jitter", () => {
  const extended = drawDraftPath(elbowPuzzle, [], [
    { x: 1, y: 3 },
    { x: 2, y: 3 },
    { x: 3, y: 3 },
  ]);
  const shortened = drawDraftPath(elbowPuzzle, [], [
    { x: 1, y: 3 },
    { x: 2, y: 3 },
  ]);

  assert.equal(
    extended.tracks.some((track) => track.x === 3 && track.y === 3),
    true,
  );
  assert.deepEqual(shortened.tracks, [
    { x: 2, y: 3, segments: [["left"]], active: 0 },
  ]);
  assert.deepEqual(
    appendDraftPathPoint(
      [
        { x: 1, y: 3 },
        { x: 2, y: 3 },
      ],
      { x: 1, y: 3 },
    ),
    [{ x: 1, y: 3 }],
  );
});

test("keeps the longest valid track prefix when a gesture overruns its goal", () => {
  const overrun = drawDraftPath(elbowPuzzle, [], [
    ...elbowPath,
    { x: 4, y: 6 },
  ]);

  assert.match(
    overrun.error,
    /START and GOAL stations only connect through their marked side/,
  );
  assert.equal(overrun.changed, true);
  assert.deepEqual(
    overrun.tracks.map(({ x, y, segments }) => ({ x, y, segments })),
    elbowCells,
  );
  assert.deepEqual(
    draftTracksToSolution(elbowPuzzle, overrun.tracks).incompleteCells,
    [],
  );
});

test("does not leave a track pointing into a rejected third junction route", () => {
  const openPuzzle = puzzle([]);
  const fullJunction = [
    {
      x: 3,
      y: 3,
      segments: [
        ["left", "right"],
        ["top", "bottom"],
      ],
      active: 0,
    },
  ];
  const overdrawn = drawDraftPath(openPuzzle, fullJunction, [
    { x: 1, y: 3 },
    { x: 2, y: 3 },
    { x: 3, y: 3 },
    { x: 3, y: 2 },
  ]);

  assert.match(overdrawn.error, /at most two routes/);
  assert.deepEqual(
    draftTrackAt(overdrawn.tracks, { x: 2, y: 3 })?.segments,
    [["left"]],
    "the last valid tile must end toward the valid prefix, not the rejected junction",
  );
  assert.deepEqual(
    draftTrackAt(overdrawn.tracks, { x: 3, y: 3 }),
    fullJunction[0],
  );
});

test("drawing through a full switch overwrites the matching route", () => {
  const openPuzzle = puzzle([]);
  const fullSwitch = [
    {
      x: 3,
      y: 3,
      segments: [
        ["left", "top"],
        ["left", "bottom"],
      ],
      active: 1,
    },
  ];
  const redrawn = drawDraftPath(openPuzzle, fullSwitch, [
    { x: 3, y: 2 },
    { x: 3, y: 3 },
    { x: 4, y: 3 },
  ]);

  assert.equal(redrawn.error, undefined);
  assert.deepEqual(
    draftTrackAt(redrawn.tracks, { x: 3, y: 3 }),
    {
      x: 3,
      y: 3,
      segments: [
        ["top", "right"],
        ["left", "bottom"],
      ],
      active: 1,
    },
  );
});
