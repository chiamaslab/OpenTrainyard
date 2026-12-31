import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  buildStarterPack,
  buildStarterPackFromSources,
  compileStarterCatalog,
  loadReferenceTrackSidecars,
  parseCsv,
} from "../scripts/build-starter-pack.mjs";

const csvUrl = new URL("../../../packs/starter/puzzles.csv", import.meta.url);
const generatedCatalogUrl = new URL(
  "../app/generated/starter-catalog.json",
  import.meta.url,
);
const publicCatalogUrl = new URL(
  "../public/packs/starter/catalog.json",
  import.meta.url,
);

test("CSV parser handles RFC 4180 quoting, commas, newlines, and CRLF", () => {
  const header =
    "order,slug,title,description,difficulty,tags,outlets,goals,obstacles,painters,splitters,reference_routes,created_at";
  const rows = parseCsv(
    `${header}\r\n1,quoted,"Title, One","Line one\nLine two",beginner,starter,1:1:right:red,3:1:left:red,,,,1:1 2:1 3:1,2026-07-30T00:00:00Z\r\n`,
  );

  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, "Title, One");
  assert.equal(rows[0].description, "Line one\nLine two");
});

test("clean-room CSV compiles deterministically into forty-two canonical puzzles", async () => {
  const csv = await readFile(csvUrl, "utf8");
  const first = await buildStarterPackFromSources(csv);
  const second = await buildStarterPackFromSources(csv);

  assert.equal(first.compiled.length, 42);
  assert.deepEqual(
    first.compiled.map(({ puzzle }) => puzzle.id),
    [
      "starter:first-delivery",
      "starter:main-line",
      "starter:westbound-return",
      "starter:double-dispatch",
      "starter:cobalt-cutaround",
      "starter:saffron-passage",
      "starter:tricolor-slalom",
      "starter:crossing-paths",
      "starter:cross-town",
      "starter:signal-steps",
      "starter:alternating-junction",
      "starter:two-tone-turnout",
      "starter:branching-yard",
      "starter:rockline-manifest",
      "starter:red-reunion",
      "starter:red-delay",
      "starter:crossing-count",
      "starter:rockbeat",
      "starter:triple-reunion",
      "starter:choose-the-join",
      "starter:red-conveyor",
      "starter:green-junction",
      "starter:orange-descent",
      "starter:purple-confluence",
      "starter:green-timing",
      "starter:purple-press",
      "starter:green-crossing",
      "starter:orange-companion",
      "starter:mirror-recipes",
      "starter:primary-schedule",
      "starter:blue-wash",
      "starter:cobalt-paint-turn",
      "starter:brush-and-blend",
      "starter:shared-brush",
      "starter:palette-wall",
      "starter:tangerine-fork",
      "starter:scissor-school",
      "starter:forked-queue",
      "starter:twin-shears",
      "starter:split-and-blend",
      "starter:second-pass",
      "starter:stone-shears",
    ],
  );
  assert.equal(
    first.files.get("manifest.json"),
    second.files.get("manifest.json"),
  );
  assert.equal(
    await readFile(generatedCatalogUrl, "utf8"),
    first.files.get("catalog.json"),
  );
  assert.equal(
    await readFile(publicCatalogUrl, "utf8"),
    first.files.get("catalog.json"),
  );
  assert.equal(first.collection.entries.length, first.compiled.length);
  assert.deepEqual(
    first.compiled.map(({ puzzle }) =>
      puzzle.tags.find((tag) => tag.startsWith("chapter-")),
    ),
    [
      ...Array(8).fill("chapter-trackwork"),
      ...Array(6).fill("chapter-dispatch"),
      ...Array(7).fill("chapter-confluence"),
      ...Array(9).fill("chapter-colour-works"),
      ...Array(5).fill("chapter-paint-shops"),
      ...Array(7).fill("chapter-scissor-yard"),
    ],
  );

  const openingTrainCounts = first.compiled
    .slice(0, 8)
    .map(({ puzzle }) =>
      puzzle.pieces
        .filter(({ kind }) => kind === "outlet")
        .reduce((total, { queue }) => total + queue.length, 0),
    );
  assert.deepEqual(openingTrainCounts, [1, 1, 1, 2, 1, 1, 3, 2]);
  assert.deepEqual(
    new Set(
      first.compiled
        .slice(0, 8)
        .flatMap(({ puzzle }) =>
          puzzle.pieces
            .filter(({ kind }) => kind === "outlet")
            .flatMap(({ queue }) => queue),
        ),
    ),
    new Set(["red", "blue", "yellow"]),
  );
  assert.deepEqual(
    first.compiled
      .map(({ puzzle }, index) => ({
        level: index + 1,
        kinds: new Set(puzzle.pieces.map(({ kind }) => kind)),
      }))
      .filter(({ kinds }) =>
        ["painter", "splitter"].some((kind) => kinds.has(kind)),
      )
      .map(({ level, kinds }) => ({
        level,
        fixedFeature: ["painter", "splitter"].find((kind) => kinds.has(kind)),
      })),
    [
      { level: 31, fixedFeature: "painter" },
      { level: 32, fixedFeature: "painter" },
      { level: 33, fixedFeature: "painter" },
      { level: 34, fixedFeature: "painter" },
      { level: 35, fixedFeature: "painter" },
      { level: 36, fixedFeature: "splitter" },
      { level: 37, fixedFeature: "splitter" },
      { level: 38, fixedFeature: "splitter" },
      { level: 39, fixedFeature: "splitter" },
      { level: 40, fixedFeature: "splitter" },
      { level: 41, fixedFeature: "splitter" },
      { level: 42, fixedFeature: "splitter" },
    ],
  );

  const combiners = first.compiled.filter(({ puzzle }) =>
    puzzle.tags.includes("merging"),
  );
  assert.deepEqual(
    combiners.map(({ puzzle }) => puzzle.id),
    [
      "starter:red-reunion",
      "starter:red-delay",
      "starter:rockbeat",
      "starter:triple-reunion",
      "starter:choose-the-join",
      "starter:red-conveyor",
      "starter:green-junction",
      "starter:orange-descent",
      "starter:purple-confluence",
      "starter:green-timing",
      "starter:purple-press",
      "starter:mirror-recipes",
      "starter:primary-schedule",
      "starter:brush-and-blend",
      "starter:split-and-blend",
    ],
  );
  assert.deepEqual(
    combiners.map(({ puzzle, solution }) => ({
      required: puzzle.pieces
        .filter(({ kind }) => kind === "goal")
        .flatMap(({ required }) => required),
      doubleTracks: solution.tracks.filter(
        ({ segments }) => segments.length === 2,
      ).length,
    })),
    [
      { required: ["red"], doubleTracks: 1 },
      { required: ["red"], doubleTracks: 2 },
      { required: ["red"], doubleTracks: 1 },
      { required: ["red"], doubleTracks: 2 },
      { required: ["red", "red", "red"], doubleTracks: 3 },
      { required: ["red", "red", "red"], doubleTracks: 1 },
      { required: ["green"], doubleTracks: 1 },
      { required: ["orange"], doubleTracks: 1 },
      { required: ["purple"], doubleTracks: 1 },
      { required: ["green"], doubleTracks: 1 },
      { required: ["purple", "purple", "purple"], doubleTracks: 1 },
      { required: ["green", "orange"], doubleTracks: 2 },
      { required: ["purple", "green", "orange"], doubleTracks: 1 },
      { required: ["green"], doubleTracks: 1 },
      { required: ["blue", "orange"], doubleTracks: 1 },
    ],
  );

  const primarySchedule = first.compiled.find(
    ({ puzzle }) => puzzle.id === "starter:primary-schedule",
  );
  assert.ok(primarySchedule, "Primary Schedule was not compiled");
  assert.equal(primarySchedule.solution.metrics.ticks, 7);

  const redDelay = first.compiled.find(
    ({ puzzle }) => puzzle.id === "starter:red-delay",
  );
  assert.ok(redDelay, "Red Delay was not compiled");
  assert.deepEqual(
    redDelay.puzzle.pieces
      .filter(({ kind }) => kind === "outlet")
      .map(({ x, y }) => ({ x, y })),
    [
      { x: 0, y: 2 },
      { x: 3, y: 1 },
    ],
  );
  assert.deepEqual(
    redDelay.solution.tracks.filter(({ segments }) => segments.length === 2),
    [
      {
        x: 3,
        y: 2,
        segments: [
          ["left", "bottom"],
          ["top", "right"],
        ],
        active: 0,
      },
      {
        x: 3,
        y: 3,
        segments: [
          ["top", "bottom"],
          ["bottom", "right"],
        ],
        active: 0,
      },
    ],
  );
  assert.equal(redDelay.solution.metrics.ticks, 8);

  const crossing = first.compiled.find(
    ({ puzzle }) => puzzle.id === "starter:crossing-paths",
  );
  assert.ok(crossing, "Crossing Paths was not compiled");
  const crossingDoubles = crossing.solution.tracks.filter(
    ({ segments }) => segments.length === 2,
  );
  assert.deepEqual(crossingDoubles, [
    {
      x: 3,
      y: 3,
      segments: [
        ["left", "right"],
        ["top", "bottom"],
      ],
      active: 0,
    },
  ]);

  const junction = first.compiled.find(
    ({ puzzle }) => puzzle.id === "starter:alternating-junction",
  );
  assert.ok(junction, "Alternating Junction was not compiled");
  const junctionDoubles = junction.solution.tracks.filter(
    ({ segments }) => segments.length === 2,
  );
  assert.deepEqual(junctionDoubles, [
    {
      x: 3,
      y: 3,
      segments: [
        ["left", "top"],
        ["left", "bottom"],
      ],
      active: 0,
    },
  ]);

  const painter = first.compiled.find(
    ({ puzzle }) => puzzle.id === "starter:cobalt-paint-turn",
  );
  assert.ok(painter, "Cobalt Paint Turn was not compiled");
  assert.deepEqual(
    painter.puzzle.pieces.find(({ kind }) => kind === "painter"),
    {
      kind: "painter",
      x: 3,
      y: 5,
      segment: ["left", "top"],
      color: "blue",
    },
  );
  assert.equal(
    painter.solution.tracks.some(({ x, y }) => x === 3 && y === 5),
    false,
  );

  const introductorySplitter = first.compiled.find(
    ({ puzzle }) => puzzle.id === "starter:scissor-school",
  );
  assert.ok(introductorySplitter, "Scissor School was not compiled");
  assert.deepEqual(
    introductorySplitter.puzzle.pieces.find(
      ({ kind }) => kind === "splitter",
    ),
    { kind: "splitter", x: 3, y: 3, inputSide: "left" },
  );
  assert.deepEqual(
    introductorySplitter.puzzle.pieces
      .filter(({ kind }) => kind === "goal")
      .flatMap(({ required }) => required),
    ["red", "red"],
  );

  const advancedSplitter = first.compiled.find(
    ({ puzzle }) => puzzle.id === "starter:tangerine-fork",
  );
  assert.ok(advancedSplitter, "Tangerine Fork was not compiled");
  assert.deepEqual(
    advancedSplitter.puzzle.pieces.find(({ kind }) => kind === "splitter"),
    { kind: "splitter", x: 3, y: 3, inputSide: "bottom" },
  );
  assert.equal(
    advancedSplitter.solution.tracks.some(
      ({ x, y }) => x === 3 && y === 3,
    ),
    false,
  );
});

test("CSV compiler rejects duplicate IDs and invalid route jumps with row numbers", async () => {
  const csv = await readFile(csvUrl, "utf8");
  const rows = csv.trimEnd().split("\n");
  const duplicate = `${rows[0]}\n${rows[1]}\n${rows[1].replace(/^1,/, "2,")}\n`;
  assert.throws(
    () => compileStarterCatalog(duplicate),
    /row 3: duplicate slug "first-delivery"/,
  );

  const jumping = `${rows[0]}\n${rows[1].replace("1:5 2:5", "1:5 3:5")}\n`;
  assert.throws(
    () => compileStarterCatalog(jumping),
    /row 2: route jumps/,
  );
});

test("CSV compiler rejects values that would violate generated schemas", async () => {
  const csv = await readFile(csvUrl, "utf8");
  const [header, firstRow] = csv.trimEnd().split("\n");
  const fields = parseCsv(`${header}\n${firstRow}\n`)[0];
  const serialize = (overrides) =>
    `${header}\n${Object.values({ ...fields, ...overrides }).join(",")}\n`;

  assert.throws(
    () => compileStarterCatalog(serialize({ created_at: "2026-07-30" })),
    /valid RFC 3339 date-time/,
  );
  assert.throws(
    () => compileStarterCatalog(serialize({ tags: "starter|bad tag" })),
    /invalid tag "bad tag"/,
  );
  assert.throws(
    () => compileStarterCatalog(serialize({ tags: "starter|starter" })),
    /duplicate tag "starter"/,
  );
  assert.throws(
    () => compileStarterCatalog(serialize({ slug: "a".repeat(183) })),
    /slug is too long/,
  );
  assert.throws(
    () =>
      compileStarterCatalog(
        serialize({ outlets: "1:5:right:red+blue+yellow+orange+green+purple+brown+red+blue+yellow+orange+green+purple" }),
      ),
    /1\.\.12 supported colors/,
  );
});

test("CSV compiler emits rocks and rejects routes or pieces that overlap them", async () => {
  const csv = await readFile(csvUrl, "utf8");
  const [header, firstRow] = csv.trimEnd().split("\n");
  const fields = parseCsv(`${header}\n${firstRow}\n`)[0];
  const serialize = (overrides) =>
    `${header}\n${Object.values({ ...fields, ...overrides }).join(",")}\n`;

  const compiled = compileStarterCatalog(
    serialize({ obstacles: "3:3|4:4" }),
  );
  assert.deepEqual(
    compiled.compiled[0].puzzle.pieces
      .filter(({ kind }) => kind === "rock")
      .map(({ x, y }) => ({ x, y })),
    [
      { x: 3, y: 3 },
      { x: 4, y: 4 },
    ],
  );

  assert.throws(
    () => compileStarterCatalog(serialize({ obstacles: "2:3" })),
    /reference route cannot pass through a rock/,
  );
  assert.throws(
    () => compileStarterCatalog(serialize({ obstacles: "1:5" })),
    /fixed pieces cannot share a cell/,
  );
});

test("CSV compiler validates synchronized merging routes and their mixed goal", async () => {
  const csv = await readFile(csvUrl, "utf8");
  const [header] = csv.trimEnd().split("\n");
  const fields = parseCsv(csv).find(
    ({ slug }) => slug === "purple-confluence",
  );
  assert.ok(fields);
  const serialize = (overrides) =>
    `${header}\n${Object.values({ ...fields, order: "1", ...overrides }).join(",")}\n`;

  const compiled = compileStarterCatalog(serialize({}));
  assert.equal(
    compiled.compiled[0].solution.metrics.ticks,
    5,
  );
  assert.throws(
    () => compileStarterCatalog(serialize({ goals: "5:3:left:green" })),
    /merged train pairs produce purple, but the goal requires green/,
  );
  assert.throws(
    () =>
      compileStarterCatalog(
        serialize({
          reference_routes:
            "1:3 2:3 3:3 4:3 5:3|3:1 3:2 4:2 4:3 5:3",
        }),
      ),
    /merging routes must arrive together/,
  );
  assert.throws(
    () =>
      compileStarterCatalog(
        serialize({ outlets: "1:3:right:red+red|3:1:bottom:blue" }),
      ),
    /merging starter needs two equally sized outlet queues/,
  );

  const queued = compileStarterCatalog(
    serialize({
      outlets:
        "1:3:right:red+blue+yellow|3:1:bottom:blue+yellow+red",
      goals: "5:3:left:purple+green+orange",
    }),
  );
  assert.equal(queued.compiled[0].solution.metrics.ticks, 7);
  assert.deepEqual(
    queued.compiled[0].puzzle.pieces
      .filter(({ kind }) => kind === "goal")
      .flatMap(({ required }) => required),
    ["purple", "green", "orange"],
  );
});

test("CSV compiler validates painter paths and both splitter outputs", async () => {
  const csv = await readFile(csvUrl, "utf8");
  const [header] = csv.trimEnd().split("\n");
  const rows = parseCsv(csv);
  const painterFields = rows.find(
    ({ slug }) => slug === "cobalt-paint-turn",
  );
  const splitterFields = rows.find(({ slug }) => slug === "tangerine-fork");
  assert.ok(painterFields);
  assert.ok(splitterFields);
  const serialize = (fields, overrides) =>
    `${header}\n${Object.values({ ...fields, order: "1", ...overrides }).join(",")}\n`;

  assert.throws(
    () =>
      compileStarterCatalog(
        serialize(painterFields, { painters: "3:5:left+bottom:blue" }),
      ),
    /uses painter 3:5 outside its fixed segment/,
  );
  assert.throws(
    () =>
      compileStarterCatalog(
        serialize(painterFields, { painters: "0:0:left+right:blue" }),
      ),
    /every painter must be used/,
  );
  assert.throws(
    () =>
      compileStarterCatalog(
        serialize(splitterFields, { splitters: "3:3:top" }),
      ),
    /must enter splitter 3:3 through its input/,
  );
  assert.throws(
    () =>
      compileStarterCatalog(
        serialize(splitterFields, {
          reference_routes:
            "3:5 3:4 3:3 2:3 1:3|3:5 3:4 3:3 2:3 2:2 3:2 4:2 4:3 5:3",
        }),
      ),
    /splitter 3:3 must use both perpendicular outputs/,
  );
  assert.throws(
    () =>
      compileStarterCatalog(
        serialize(painterFields, { painters: "1:5:left+top:blue" }),
      ),
    /fixed pieces cannot share a cell/,
  );
  assert.throws(
    () =>
      compileStarterCatalog(
        serialize(painterFields, { goals: "3:1:bottom:red" }),
      ),
    /route to goal 3:1 delivers blue, but the goal requires red/,
  );
  assert.throws(
    () =>
      compileStarterCatalog(
        serialize(splitterFields, {
          goals: "1:3:right:red|5:3:left:yellow",
        }),
      ),
    /route to goal 1:3 delivers yellow, but the goal requires red/,
  );
});

test("CSV compiler derives ticks from each train's actual switch branch", async () => {
  const csv = await readFile(csvUrl, "utf8");
  const [header] = csv.trimEnd().split("\n");
  const junctionFields = parseCsv(csv).find(
    ({ slug }) => slug === "alternating-junction",
  );
  assert.ok(junctionFields);
  const unequalBranches = {
    ...junctionFields,
    order: "1",
    goals: "5:1:left:red|3:5:top:red",
    reference_routes:
      "1:3 2:3 3:3 3:2 3:1 4:1 5:1|1:3 2:3 3:3 3:4 3:5",
  };
  const compiled = compileStarterCatalog(
    `${header}\n${Object.values(unequalBranches).join(",")}\n`,
  );

  assert.equal(compiled.compiled[0].solution.metrics.ticks, 7);
});

test("explicit reference tracks preserve canonical cells and active switch state", async () => {
  const csv = await readFile(csvUrl, "utf8");
  const [header, firstRow] = csv.trimEnd().split("\n");
  const fields = parseCsv(`${header}\n${firstRow}\n`)[0];
  const explicitCsv = `${header}\n${Object.values({
    ...fields,
    reference_routes: "@tracks",
  }).join(",")}\n`;
  const tracks = [
    {
      x: 2,
      y: 1,
      segments: [["bottom", "right"]],
      active: 0,
    },
    {
      x: 3,
      y: 1,
      segments: [["left", "right"]],
      active: 0,
    },
    {
      x: 4,
      y: 1,
      segments: [["left", "right"]],
      active: 0,
    },
    {
      x: 2,
      y: 2,
      segments: [["top", "bottom"]],
      active: 0,
    },
    {
      x: 2,
      y: 3,
      segments: [
        ["top", "bottom"],
        ["bottom", "right"],
      ],
      active: 1,
    },
    {
      x: 3,
      y: 3,
      segments: [["left", "bottom"]],
      active: 0,
    },
    {
      x: 2,
      y: 4,
      segments: [
        ["top", "bottom"],
        ["top", "right"],
      ],
      active: 0,
    },
    {
      x: 3,
      y: 4,
      segments: [["left", "top"]],
      active: 0,
    },
    {
      x: 2,
      y: 5,
      segments: [["left", "top"]],
      active: 0,
    },
  ];

  const first = buildStarterPack(explicitCsv, {
    referenceTracks: new Map([["first-delivery", JSON.stringify(tracks)]]),
  });
  const second = await buildStarterPackFromSources(explicitCsv, {
    referenceTracks: { "first-delivery": tracks },
  });

  assert.deepEqual(first.compiled[0].solution.tracks, tracks);
  assert.deepEqual(second.compiled[0].solution.tracks, tracks);
  assert.equal(first.compiled[0].solution.metrics.ticks, undefined);
  assert.equal(
    Object.hasOwn(first.compiled[0].solution.metrics, "ticks"),
    false,
  );
  assert.equal(
    first.compiled[0].solution.contentHash,
    second.compiled[0].solution.contentHash,
  );
});

test("explicit reference-track sidecars load by slug and reject noncanonical geometry", async () => {
  const csv = await readFile(csvUrl, "utf8");
  const [header, firstRow] = csv.trimEnd().split("\n");
  const fields = parseCsv(`${header}\n${firstRow}\n`)[0];
  const explicitCsv = `${header}\n${Object.values({
    ...fields,
    reference_routes: "@tracks",
  }).join(",")}\n`;
  const requested = [];
  const loaded = await loadReferenceTrackSidecars(explicitCsv, {
    directory: "/virtual/reference-tracks",
    read: async (pathname) => {
      requested.push(pathname);
      return Buffer.from("[]");
    },
  });
  assert.deepEqual(requested, [
    "/virtual/reference-tracks/first-delivery.tracks.json",
  ]);
  assert.equal(loaded.get("first-delivery").toString("utf8"), "[]");

  assert.throws(
    () => compileStarterCatalog(explicitCsv),
    /first-delivery\.tracks\.json was not provided/,
  );
  assert.throws(
    () =>
      compileStarterCatalog(explicitCsv, {
        referenceTracks: {
          "first-delivery": [
            {
              x: 2,
              y: 1,
              segments: [["top", "left"]],
              active: 0,
            },
          ],
        },
      }),
    /two different sides in canonical order/,
  );
  assert.throws(
    () =>
      compileStarterCatalog(explicitCsv, {
        referenceTracks: {
          "first-delivery": [
            {
              x: 2,
              y: 2,
              segments: [["top", "bottom"]],
              active: 0,
            },
            {
              x: 2,
              y: 1,
              segments: [["left", "right"]],
              active: 0,
            },
          ],
        },
      }),
    /canonical row-major order/,
  );
  assert.throws(
    () =>
      compileStarterCatalog(explicitCsv, {
        referenceTracks: {
          "first-delivery": [
            {
              x: 1,
              y: 5,
              segments: [["left", "right"]],
              active: 0,
            },
          ],
        },
      }),
    /overlaps the fixed piece/,
  );
  assert.throws(
    () =>
      compileStarterCatalog(explicitCsv, {
        referenceTracks: {
          "first-delivery": [
            {
              x: 2,
              y: 1,
              segments: [["left", "right"]],
              active: 1,
            },
          ],
        },
      }),
    /active must select an existing segment/,
  );
});

test("explicit reference tracks reject off-board and dangling segment endpoints", () => {
  const header =
    "order,slug,title,description,difficulty,tags,outlets,goals,obstacles,painters,splitters,reference_routes,created_at";
  const csv = `${header}\n1,endpoint-check,Endpoint Check,Checks every explicit endpoint.,beginner,starter,1:1:right:red,3:1:left:red,,,,@tracks,2026-07-30T00:00:00Z\n`;
  const validTrack = {
    x: 2,
    y: 1,
    segments: [["left", "right"]],
    active: 0,
  };

  assert.throws(
    () =>
      compileStarterCatalog(csv, {
        referenceTracks: {
          "endpoint-check": [
            {
              x: 0,
              y: 0,
              segments: [["left", "top"]],
              active: 0,
            },
            validTrack,
          ],
        },
      }),
    /points off the board through left/,
  );
  assert.throws(
    () =>
      compileStarterCatalog(csv, {
        referenceTracks: {
          "endpoint-check": [
            validTrack,
            {
              x: 5,
              y: 5,
              segments: [["left", "top"]],
              active: 0,
            },
          ],
        },
      }),
    /is not reciprocated by track at 4:5/,
  );
});

test("explicit reference tracks reject rocks and incompatible fixed-piece ports", () => {
  const header =
    "order,slug,title,description,difficulty,tags,outlets,goals,obstacles,painters,splitters,reference_routes,created_at";
  const wrongGoalPort = `${header}\n1,wrong-goal-port,Wrong Goal Port,Checks fixed ports.,beginner,starter,1:1:right:red,3:1:top:red,,,,@tracks,2026-07-30T00:00:00Z\n`;
  assert.throws(
    () =>
      compileStarterCatalog(wrongGoalPort, {
        referenceTracks: {
          "wrong-goal-port": [
            {
              x: 2,
              y: 1,
              segments: [["left", "right"]],
              active: 0,
            },
          ],
        },
      }),
    /does not meet a compatible port at 3:1/,
  );

  const rock = `${header}\n1,rock-port,Rock Port,Checks rock blocking.,beginner,starter,1:1:right:red,5:1:left:red,3:1,,,@tracks,2026-07-30T00:00:00Z\n`;
  assert.throws(
    () =>
      compileStarterCatalog(rock, {
        referenceTracks: {
          "rock-port": [
            {
              x: 2,
              y: 1,
              segments: [["left", "right"]],
              active: 0,
            },
            {
              x: 4,
              y: 1,
              segments: [["left", "right"]],
              active: 0,
            },
          ],
        },
      }),
    /does not meet a compatible port at 3:1/,
  );
});

test("explicit reference tracks accept outlet, goal, painter, and splitter ports", () => {
  const header =
    "order,slug,title,description,difficulty,tags,outlets,goals,obstacles,painters,splitters,reference_routes,created_at";
  const painterCsv = `${header}\n1,painter-ports,Painter Ports,Checks painter ports.,beginner,starter,0:3:right:red,6:3:left:blue,,3:3:left+right:blue,,@tracks,2026-07-30T00:00:00Z\n`;
  const painterTracks = [1, 2, 4, 5].map((x) => ({
    x,
    y: 3,
    segments: [["left", "right"]],
    active: 0,
  }));
  assert.doesNotThrow(() =>
    compileStarterCatalog(painterCsv, {
      referenceTracks: { "painter-ports": painterTracks },
    }),
  );

  const splitterCsv = `${header}\n1,splitter-ports,Splitter Ports,Checks every splitter port.,beginner,starter,0:3:right:red,3:0:bottom:red|3:6:top:red,,,3:3:left,@tracks,2026-07-30T00:00:00Z\n`;
  const splitterTracks = [
    {
      x: 3,
      y: 1,
      segments: [["top", "bottom"]],
      active: 0,
    },
    {
      x: 3,
      y: 2,
      segments: [["top", "bottom"]],
      active: 0,
    },
    {
      x: 1,
      y: 3,
      segments: [["left", "right"]],
      active: 0,
    },
    {
      x: 2,
      y: 3,
      segments: [["left", "right"]],
      active: 0,
    },
    {
      x: 3,
      y: 4,
      segments: [["top", "bottom"]],
      active: 0,
    },
    {
      x: 3,
      y: 5,
      segments: [["top", "bottom"]],
      active: 0,
    },
  ];
  assert.doesNotThrow(() =>
    compileStarterCatalog(splitterCsv, {
      referenceTracks: { "splitter-ports": splitterTracks },
    }),
  );
  assert.throws(
    () =>
      compileStarterCatalog(splitterCsv, {
        referenceTracks: {
          "splitter-ports": [
            {
              x: 4,
              y: 3,
              segments: [["left", "right"]],
              active: 0,
            },
          ],
        },
      }),
    /does not meet a compatible port at 3:3/,
  );
});
