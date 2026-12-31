import { createHash } from "node:crypto";
import { readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDir, "../../..");
const packRoot = path.join(repositoryRoot, "packs/starter");
const csvPath = path.join(packRoot, "puzzles.csv");
const referenceTracksRoot = path.join(packRoot, "reference-tracks");

const RULESET = "classic@1";
const SCHEMA_VERSION = 1;
const CSV_HEADERS = [
  "order",
  "slug",
  "title",
  "description",
  "difficulty",
  "tags",
  "outlets",
  "goals",
  "obstacles",
  "painters",
  "splitters",
  "reference_routes",
  "created_at",
];
const SIDES = new Set(["top", "right", "bottom", "left"]);
const COLORS = new Set([
  "red",
  "blue",
  "yellow",
  "orange",
  "green",
  "purple",
  "brown",
]);
const DIFFICULTIES = new Set([
  "beginner",
  "intermediate",
  "expert",
  "unrated",
]);
const SIDE_RANK = new Map([
  ["left", 0],
  ["top", 1],
  ["bottom", 2],
  ["right", 3],
]);
const SIDE_DELTAS = {
  top: [0, -1],
  right: [1, 0],
  bottom: [0, 1],
  left: [-1, 0],
};
const OPPOSITE_SIDE = {
  top: "bottom",
  right: "left",
  bottom: "top",
  left: "right",
};
const LICENSE = {
  status: "cleared",
  spdxExpression: "CC0-1.0",
  licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
  copyrightHolders: ["OpenTrainyard contributors"],
  attribution: [],
};
const EXPLICIT_TRACKS_SENTINEL = "@tracks";
const MAX_REFERENCE_TRACKS_BYTES = 64 * 1024;

function fail(rowNumber, message) {
  throw new Error(`puzzles.csv row ${rowNumber}: ${message}`);
}

function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  return `{${Object.keys(value)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
    .join(",")}}`;
}

function sha256(value) {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

function jsonBytes(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function contentHash(value) {
  return sha256(canonicalJson(value));
}

function parseInteger(value, name, rowNumber, minimum, maximum) {
  if (!/^-?\d+$/.test(value)) {
    fail(rowNumber, `${name} must be an integer`);
  }
  const parsed = Number(value);
  if (parsed < minimum || parsed > maximum) {
    fail(rowNumber, `${name} must be between ${minimum} and ${maximum}`);
  }
  return parsed;
}

function isIsoDateTime(value) {
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|([+-])(\d{2}):(\d{2}))$/.exec(
      value,
    );
  if (!match) return false;

  const [, year, month, day, hour, minute, second, , offsetHour, offsetMinute] =
    match;
  const numericYear = Number(year);
  const numericMonth = Number(month);
  const numericDay = Number(day);
  const daysInMonth = new Date(
    Date.UTC(numericYear, numericMonth, 0),
  ).getUTCDate();

  return (
    numericMonth >= 1 &&
    numericMonth <= 12 &&
    numericDay >= 1 &&
    numericDay <= daysInMonth &&
    Number(hour) <= 23 &&
    Number(minute) <= 59 &&
    Number(second) <= 59 &&
    (offsetHour === undefined ||
      (Number(offsetHour) <= 23 && Number(offsetMinute) <= 59))
  );
}

function parsePoint(value, rowNumber, fieldName = "route coordinate") {
  const match = /^([0-6]):([0-6])$/.exec(value);
  if (!match) {
    fail(rowNumber, `${fieldName} "${value}" must use x:y within 0..6`);
  }
  return { x: Number(match[1]), y: Number(match[2]) };
}

function parseColors(value, fieldName, rowNumber) {
  const colors = value.split("+");
  if (
    colors.length < 1 ||
    colors.length > 12 ||
    colors.some((color) => !COLORS.has(color))
  ) {
    fail(
      rowNumber,
      `${fieldName} must contain 1..12 supported colors joined with +`,
    );
  }
  return colors;
}

function parseSides(value, fieldName, rowNumber) {
  const sides = value.split("+");
  if (
    sides.length < 1 ||
    sides.length > 4 ||
    new Set(sides).size !== sides.length ||
    sides.some((side) => !SIDES.has(side))
  ) {
    fail(
      rowNumber,
      `${fieldName} must contain 1..4 unique sides joined with +`,
    );
  }
  return sides;
}

function parseOutlets(value, rowNumber) {
  if (!value) fail(rowNumber, "outlets cannot be empty");
  return value.split("|").map((entry, index) => {
    const parts = entry.split(":");
    if (parts.length !== 4) {
      fail(
        rowNumber,
        `outlet ${index + 1} must use x:y:direction:color+color`,
      );
    }
    const [x, y, direction, colors] = parts;
    if (!SIDES.has(direction)) {
      fail(rowNumber, `unsupported outlet direction "${direction}"`);
    }
    return {
      kind: "outlet",
      x: parseInteger(x, `outlet ${index + 1} x`, rowNumber, 0, 6),
      y: parseInteger(y, `outlet ${index + 1} y`, rowNumber, 0, 6),
      direction,
      queue: parseColors(colors, `outlet ${index + 1} queue`, rowNumber),
    };
  });
}

function parseGoals(value, rowNumber) {
  if (!value) fail(rowNumber, "goals cannot be empty");
  return value.split("|").map((entry, index) => {
    const parts = entry.split(":");
    if (parts.length !== 4) {
      fail(
        rowNumber,
        `goal ${index + 1} must use x:y:side+side:color+color`,
      );
    }
    const [x, y, sides, colors] = parts;
    return {
      kind: "goal",
      x: parseInteger(x, `goal ${index + 1} x`, rowNumber, 0, 6),
      y: parseInteger(y, `goal ${index + 1} y`, rowNumber, 0, 6),
      acceptedSides: parseSides(
        sides,
        `goal ${index + 1} accepted sides`,
        rowNumber,
      ),
      required: parseColors(
        colors,
        `goal ${index + 1} requirements`,
        rowNumber,
      ),
    };
  });
}

function parseObstacles(value, rowNumber) {
  if (!value) return [];
  return value.split("|").map((coordinate) => ({
    kind: "rock",
    ...parsePoint(coordinate, rowNumber, "obstacle coordinate"),
  }));
}

function parsePainters(value, rowNumber) {
  if (!value) return [];
  return value.split("|").map((entry, index) => {
    const parts = entry.split(":");
    if (parts.length !== 4) {
      fail(
        rowNumber,
        `painter ${index + 1} must use x:y:side+side:color`,
      );
    }
    const [x, y, sidesValue, color] = parts;
    const sides = parseSides(
      sidesValue,
      `painter ${index + 1} segment`,
      rowNumber,
    );
    if (sides.length !== 2) {
      fail(rowNumber, `painter ${index + 1} segment needs exactly two sides`);
    }
    if (!COLORS.has(color)) {
      fail(rowNumber, `unsupported painter color "${color}"`);
    }
    return {
      kind: "painter",
      x: parseInteger(x, `painter ${index + 1} x`, rowNumber, 0, 6),
      y: parseInteger(y, `painter ${index + 1} y`, rowNumber, 0, 6),
      segment: canonicalSegment(sides[0], sides[1]),
      color,
    };
  });
}

function parseSplitters(value, rowNumber) {
  if (!value) return [];
  return value.split("|").map((entry, index) => {
    const parts = entry.split(":");
    if (parts.length !== 3) {
      fail(rowNumber, `splitter ${index + 1} must use x:y:input-side`);
    }
    const [x, y, inputSide] = parts;
    if (!SIDES.has(inputSide)) {
      fail(rowNumber, `unsupported splitter input side "${inputSide}"`);
    }
    return {
      kind: "splitter",
      x: parseInteger(x, `splitter ${index + 1} x`, rowNumber, 0, 6),
      y: parseInteger(y, `splitter ${index + 1} y`, rowNumber, 0, 6),
      inputSide,
    };
  });
}

function parseRoutes(value, rowNumber) {
  if (!value) fail(rowNumber, "reference_routes cannot be empty");
  return value.split("|").map((route) =>
    route
      .trim()
      .split(/\s+/)
      .map((coordinate) => parsePoint(coordinate, rowNumber)),
  );
}

function referenceTrackSource(referenceTracks, slug, rowNumber) {
  const value =
    referenceTracks instanceof Map
      ? referenceTracks.get(slug)
      : referenceTracks?.[slug];
  if (value === undefined) {
    fail(
      rowNumber,
      `reference_routes is ${EXPLICIT_TRACKS_SENTINEL}, but reference-tracks/${slug}.tracks.json was not provided`,
    );
  }
  return value;
}

function pointKey(point) {
  return `${point.x}:${point.y}`;
}

function directionBetween(from, to, rowNumber) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1) {
    fail(
      rowNumber,
      `route jumps between ${pointKey(from)} and ${pointKey(to)}`,
    );
  }
  if (dx === -1) return "left";
  if (dx === 1) return "right";
  if (dy === -1) return "top";
  return "bottom";
}

function canonicalSegment(first, second) {
  return [first, second].sort(
    (left, right) => SIDE_RANK.get(left) - SIDE_RANK.get(right),
  );
}

function isCanonicalSegment(segment) {
  return (
    Array.isArray(segment) &&
    segment.length === 2 &&
    SIDES.has(segment[0]) &&
    SIDES.has(segment[1]) &&
    segment[0] !== segment[1] &&
    canonicalSegment(segment[0], segment[1]).every(
      (side, index) => side === segment[index],
    )
  );
}

function parseReferenceTracks(source, slug, rowNumber, fixedByKey) {
  let parsed = source;
  if (typeof source === "string" || Buffer.isBuffer(source)) {
    const bytes = Buffer.isBuffer(source) ? source : Buffer.from(source);
    if (bytes.byteLength > MAX_REFERENCE_TRACKS_BYTES) {
      fail(
        rowNumber,
        `reference-tracks/${slug}.tracks.json exceeds the 64 KiB limit`,
      );
    }
    try {
      parsed = JSON.parse(bytes.toString("utf8"));
    } catch (error) {
      fail(
        rowNumber,
        `reference-tracks/${slug}.tracks.json is not valid JSON: ${error.message}`,
      );
    }
  }

  if (!Array.isArray(parsed) || parsed.length > 49) {
    fail(
      rowNumber,
      `reference-tracks/${slug}.tracks.json must be an array of at most 49 track cells`,
    );
  }

  const seenCells = new Set();
  let previousCellRank = -1;
  const tracks = parsed.map((candidate, index) => {
    const location = `reference-tracks/${slug}.tracks.json cell ${index + 1}`;
    if (
      candidate === null ||
      typeof candidate !== "object" ||
      Array.isArray(candidate)
    ) {
      fail(rowNumber, `${location} must be an object`);
    }
    const keys = Object.keys(candidate).sort();
    if (
      keys.length !== 4 ||
      keys.some(
        (key, keyIndex) =>
          key !== ["active", "segments", "x", "y"][keyIndex],
      )
    ) {
      fail(
        rowNumber,
        `${location} must contain only x, y, segments, and active`,
      );
    }
    if (
      !Number.isInteger(candidate.x) ||
      candidate.x < 0 ||
      candidate.x > 6 ||
      !Number.isInteger(candidate.y) ||
      candidate.y < 0 ||
      candidate.y > 6
    ) {
      fail(rowNumber, `${location} coordinates must be integers within 0..6`);
    }

    const key = `${candidate.x}:${candidate.y}`;
    if (seenCells.has(key)) {
      fail(rowNumber, `${location} duplicates track cell ${key}`);
    }
    seenCells.add(key);
    if (fixedByKey.has(key)) {
      fail(rowNumber, `${location} overlaps the fixed piece at ${key}`);
    }

    const cellRank = candidate.y * 7 + candidate.x;
    if (cellRank <= previousCellRank) {
      fail(
        rowNumber,
        `reference-tracks/${slug}.tracks.json cells must use canonical row-major order`,
      );
    }
    previousCellRank = cellRank;

    if (
      !Array.isArray(candidate.segments) ||
      candidate.segments.length < 1 ||
      candidate.segments.length > 2
    ) {
      fail(rowNumber, `${location} needs one or two track segments`);
    }
    const segmentKeys = new Set();
    const segments = candidate.segments.map((segment, segmentIndex) => {
      if (!isCanonicalSegment(segment)) {
        fail(
          rowNumber,
          `${location} segment ${segmentIndex + 1} must contain two different sides in canonical order`,
        );
      }
      const segmentKey = segment.join(",");
      if (segmentKeys.has(segmentKey)) {
        fail(rowNumber, `${location} contains a duplicate segment`);
      }
      segmentKeys.add(segmentKey);
      return [...segment];
    });

    if (
      !Number.isInteger(candidate.active) ||
      candidate.active < 0 ||
      candidate.active >= segments.length ||
      (segments.length === 1 && candidate.active !== 0)
    ) {
      fail(
        rowNumber,
        `${location} active must select an existing segment (and be 0 for a single segment)`,
      );
    }

    return {
      x: candidate.x,
      y: candidate.y,
      segments,
      active: candidate.active,
    };
  });
  validateReferenceTrackConnectivity(tracks, slug, rowNumber, fixedByKey);
  return tracks;
}

function fixedPiecePorts(piece) {
  if (piece.kind === "outlet") return [piece.direction];
  if (piece.kind === "goal") return piece.acceptedSides;
  if (piece.kind === "painter") return piece.segment;
  if (piece.kind === "splitter") {
    return [piece.inputSide, ...splitterOutputSides(piece.inputSide)];
  }
  return [];
}

function validateReferenceTrackConnectivity(
  tracks,
  slug,
  rowNumber,
  fixedByKey,
) {
  const tracksByKey = new Map(
    tracks.map((track) => [`${track.x}:${track.y}`, track]),
  );
  for (const [trackIndex, track] of tracks.entries()) {
    for (const [segmentIndex, segment] of track.segments.entries()) {
      for (const side of segment) {
        const [dx, dy] = SIDE_DELTAS[side];
        const neighbor = { x: track.x + dx, y: track.y + dy };
        const location = `reference-tracks/${slug}.tracks.json cell ${trackIndex + 1} segment ${segmentIndex + 1}`;
        if (
          neighbor.x < 0 ||
          neighbor.x > 6 ||
          neighbor.y < 0 ||
          neighbor.y > 6
        ) {
          fail(
            rowNumber,
            `${location} points off the board through ${side}`,
          );
        }

        const neighborKey = `${neighbor.x}:${neighbor.y}`;
        const fixed = fixedByKey.get(neighborKey);
        const reciprocalSide = OPPOSITE_SIDE[side];
        if (fixed) {
          if (!fixedPiecePorts(fixed).includes(reciprocalSide)) {
            fail(
              rowNumber,
              `${location} does not meet a compatible port at ${neighborKey}`,
            );
          }
          continue;
        }

        const neighborTrack = tracksByKey.get(neighborKey);
        if (
          !neighborTrack?.segments.some((candidate) =>
            candidate.includes(reciprocalSide),
          )
        ) {
          fail(
            rowNumber,
            `${location} is not reciprocated by track at ${neighborKey}`,
          );
        }
      }
    }
  }
}

function splitterOutputSides(inputSide) {
  return inputSide === "top" || inputSide === "bottom"
    ? ["left", "right"]
    : ["top", "bottom"];
}

function splitterOutputColor(inputSide, outputSide, color, rowNumber) {
  const [blueComponent, redComponent] =
    color === "orange"
      ? ["yellow", "red"]
      : color === "green"
        ? ["blue", "yellow"]
        : color === "purple"
          ? ["blue", "red"]
          : [color, color];
  const blueOutput =
    inputSide === "bottom"
      ? "left"
      : inputSide === "top"
        ? "right"
        : inputSide === "left"
          ? "top"
          : "bottom";
  const redOutput =
    inputSide === "bottom"
      ? "right"
      : inputSide === "top"
        ? "left"
        : inputSide === "left"
          ? "bottom"
          : "top";

  if (outputSide === blueOutput) return blueComponent;
  if (outputSide === redOutput) return redComponent;
  fail(
    rowNumber,
    `splitter output "${outputSide}" is not perpendicular to input "${inputSide}"`,
  );
}

function colorList(colors) {
  return [...colors].sort().join("+");
}

function mixColors(left, right) {
  if (left === right) return left;
  const pair = new Set([left, right]);
  if (pair.has("red") && pair.has("yellow")) return "orange";
  if (pair.has("red") && pair.has("blue")) return "purple";
  if (pair.has("yellow") && pair.has("blue")) return "green";
  return "brown";
}

export function parseCsv(text) {
  if (Buffer.byteLength(text, "utf8") > 1024 * 1024) {
    throw new Error("puzzles.csv exceeds the 1 MiB starter-pack limit");
  }

  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += character;
      }
      continue;
    }

    if (character === '"') {
      if (field.length > 0) {
        throw new Error(`Unexpected quote near CSV row ${rows.length + 1}`);
      }
      quoted = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }

  if (quoted) throw new Error("Unterminated quoted CSV field");
  row.push(field);
  if (row.some((value) => value.length > 0)) rows.push(row);
  if (rows.length < 2) throw new Error("puzzles.csv needs a header and data");

  const [headers, ...dataRows] = rows;
  if (
    headers.length !== CSV_HEADERS.length ||
    headers.some((header, index) => header !== CSV_HEADERS[index])
  ) {
    throw new Error(
      `puzzles.csv headers must be exactly: ${CSV_HEADERS.join(",")}`,
    );
  }

  return dataRows.map((values, index) => {
    if (values.length !== headers.length) {
      fail(index + 2, `expected ${headers.length} fields, found ${values.length}`);
    }
    return Object.fromEntries(
      headers.map((header, headerIndex) => [header, values[headerIndex]]),
    );
  });
}

function provenance(createdAt, role, statement, origin = "clean-room") {
  return {
    origin,
    createdAt,
    creators: [{ name: "OpenTrainyard contributors", role }],
    sources: [],
    statement,
  };
}

export function compileStarterCatalog(csvText, { referenceTracks = new Map() } = {}) {
  const rows = parseCsv(csvText);
  const seenSlugs = new Set();
  const seenIds = new Set();

  const compiled = rows.map((row, index) => {
    const rowNumber = index + 2;
    const order = parseInteger(row.order, "order", rowNumber, 1, 9999);
    if (order !== index + 1) {
      fail(rowNumber, `order must be ${index + 1}`);
    }
    if (!/^[a-z0-9][a-z0-9-]*$/.test(row.slug)) {
      fail(rowNumber, "slug must contain lowercase letters, digits, or hyphens");
    }
    if (seenSlugs.has(row.slug)) fail(rowNumber, `duplicate slug "${row.slug}"`);
    seenSlugs.add(row.slug);

    const id = `starter:${row.slug}`;
    const solutionId = `${id}:reference`;
    if (solutionId.length > 200) {
      fail(rowNumber, "slug is too long for generated stable IDs");
    }
    if (seenIds.has(id)) fail(rowNumber, `duplicate puzzle id "${id}"`);
    seenIds.add(id);
    if (!row.title || row.title.length > 101) {
      fail(
        rowNumber,
        "title must contain 1..101 characters so generated solution titles remain valid",
      );
    }
    if (row.description.length > 2000) {
      fail(rowNumber, "description exceeds 2000 characters");
    }
    if (!DIFFICULTIES.has(row.difficulty)) {
      fail(rowNumber, `unsupported difficulty "${row.difficulty}"`);
    }
    if (!isIsoDateTime(row.created_at)) {
      fail(rowNumber, "created_at must be a valid RFC 3339 date-time");
    }
    const tags = row.tags === "" ? [] : row.tags.split("|");
    const seenTags = new Set();
    for (const tag of tags) {
      if (!/^[a-z0-9][a-z0-9-]*$/.test(tag) || tag.length > 50) {
        fail(rowNumber, `invalid tag "${tag}"`);
      }
      if (seenTags.has(tag)) fail(rowNumber, `duplicate tag "${tag}"`);
      seenTags.add(tag);
    }

    const outlets = parseOutlets(row.outlets, rowNumber);
    const goals = parseGoals(row.goals, rowNumber);
    const obstacles = parseObstacles(row.obstacles, rowNumber);
    const painters = parsePainters(row.painters, rowNumber);
    const splitters = parseSplitters(row.splitters, rowNumber);
    const usesExplicitTracks =
      row.reference_routes === EXPLICIT_TRACKS_SENTINEL;
    const routes = usesExplicitTracks
      ? []
      : parseRoutes(row.reference_routes, rowNumber);
    const pieces = [
      ...outlets,
      ...goals,
      ...obstacles,
      ...painters,
      ...splitters,
    ];
    const pieceKeys = pieces.map(pointKey);
    if (new Set(pieceKeys).size !== pieceKeys.length) {
      fail(rowNumber, "fixed pieces cannot share a cell");
    }
    const fixedByKey = new Map(pieces.map((piece) => [pointKey(piece), piece]));
    const deliveryTicks = [];

    if (!usesExplicitTracks) {
    const mergingProfile = tags.includes("merging");
    const mergingQueueLength = outlets[0]?.queue.length ?? 0;
    if (!mergingProfile && routes.length !== goals.length) {
      fail(
        rowNumber,
        "this starter profile needs one reference route per goal",
      );
    }
    if (
      mergingProfile &&
      (routes.length !== 2 ||
        outlets.length !== 2 ||
        goals.length !== 1 ||
        outlets.some(({ queue }) => queue.length !== mergingQueueLength) ||
        goals[0].required.length !== mergingQueueLength ||
        painters.length > 0 ||
        splitters.length > 0)
    ) {
      fail(
        rowNumber,
        "a merging starter needs two equally sized outlet queues, one goal with one requirement per pair, two routes, and no painter or splitter",
      );
    }

    const usedOutlets = new Set();
    const usedGoals = new Set();
    const usedPainters = new Set();
    const splitterOutputs = new Map(
      splitters.map((splitter) => [pointKey(splitter), new Set()]),
    );
    const validatedRoutes = [];
    for (const route of routes) {
      if (route.length < 3) fail(rowNumber, "a reference route is too short");
      const routeKeys = route.map(pointKey);
      if (new Set(routeKeys).size !== routeKeys.length) {
        fail(rowNumber, "a reference route cannot revisit a cell");
      }
      for (let routeIndex = 1; routeIndex < route.length; routeIndex += 1) {
        directionBetween(route[routeIndex - 1], route[routeIndex], rowNumber);
      }
      route.slice(1, -1).forEach((point, routeIndex) => {
        const piece = fixedByKey.get(pointKey(point));
        if (!piece) return;
        const previous = route[routeIndex];
        const next = route[routeIndex + 2];
        const incoming = directionBetween(point, previous, rowNumber);
        const outgoing = directionBetween(point, next, rowNumber);

        if (piece.kind === "rock") {
          fail(rowNumber, "a reference route cannot pass through a rock");
        }
        if (piece.kind === "painter") {
          if (
            canonicalSegment(incoming, outgoing).join(",") !==
            piece.segment.join(",")
          ) {
            fail(
              rowNumber,
              `a route uses painter ${pointKey(piece)} outside its fixed segment`,
            );
          }
          usedPainters.add(pointKey(piece));
          return;
        }
        if (piece.kind === "splitter") {
          if (
            incoming !== piece.inputSide ||
            !splitterOutputSides(piece.inputSide).includes(outgoing)
          ) {
            fail(
              rowNumber,
              `a route must enter splitter ${pointKey(piece)} through its input and leave through a perpendicular output`,
            );
          }
          splitterOutputs.get(pointKey(piece)).add(outgoing);
          return;
        }
        fail(rowNumber, "a reference route cannot pass through another fixed piece");
      });

      const outlet = outlets.find(
        (candidate) => pointKey(candidate) === pointKey(route[0]),
      );
      const goal = goals.find(
        (candidate) => pointKey(candidate) === pointKey(route.at(-1)),
      );
      if (!outlet) {
        fail(rowNumber, "every reference route must begin at an outlet");
      }
      if (!goal) {
        fail(rowNumber, "every reference route must end at a goal");
      }
      if (!mergingProfile && usedGoals.has(pointKey(goal))) {
        fail(rowNumber, "each goal needs exactly one reference route");
      }
      usedOutlets.add(pointKey(outlet));
      usedGoals.add(pointKey(goal));
      validatedRoutes.push({ route, outlet, goal });

      if (
        directionBetween(route[0], route[1], rowNumber) !== outlet.direction
      ) {
        fail(rowNumber, "an outlet direction does not match its reference route");
      }
      const goalSide = directionBetween(route.at(-1), route.at(-2), rowNumber);
      if (!goal.acceptedSides.includes(goalSide)) {
        fail(rowNumber, "a goal side does not match its reference route");
      }
    }

    if (usedOutlets.size !== outlets.length || usedGoals.size !== goals.length) {
      fail(rowNumber, "every outlet and goal must be used by a reference route");
    }
    if (usedPainters.size !== painters.length) {
      fail(rowNumber, "every painter must be used by a reference route");
    }
    for (const splitter of splitters) {
      const usedOutputs = splitterOutputs.get(pointKey(splitter));
      if (
        usedOutputs.size !== 2 ||
        splitterOutputSides(splitter.inputSide).some(
          (side) => !usedOutputs.has(side),
        )
      ) {
        fail(
          rowNumber,
          `splitter ${pointKey(splitter)} must use both perpendicular outputs`,
        );
      }
    }

    if (mergingProfile) {
      const [left, right] = validatedRoutes;
      const sharedIndex = left.route.findIndex(
        (point, index) =>
          index > 0 &&
          index < right.route.length &&
          pointKey(point) === pointKey(right.route[index]),
      );
      if (
        sharedIndex < 0 ||
        left.route.length !== right.route.length ||
        left.route.length - sharedIndex < 3 ||
        left.route
          .slice(sharedIndex)
          .some(
            (point, index) =>
              pointKey(point) !== pointKey(right.route[sharedIndex + index]),
          ) ||
        pointKey(left.route[sharedIndex - 1]) ===
          pointKey(right.route[sharedIndex - 1])
      ) {
        fail(
          rowNumber,
          "merging routes must arrive together from different directions and share one continuous rail to the goal",
        );
      }

      const mixedColors = left.outlet.queue.map((leftColor, emissionIndex) =>
        mixColors(leftColor, right.outlet.queue[emissionIndex]),
      );
      if (colorList(goals[0].required) !== colorList(mixedColors)) {
        fail(
          rowNumber,
          `merged train pairs produce ${mixedColors.join("+")}, but the goal requires ${goals[0].required.join("+")}`,
        );
      }
      mixedColors.forEach((_color, emissionIndex) => {
        deliveryTicks.push(left.route.length + emissionIndex);
      });
    } else {
      for (const outlet of outlets) {
        const outletRoutes = validatedRoutes.filter(
          ({ outlet: routeOutlet }) =>
            pointKey(routeOutlet) === pointKey(outlet),
        );
        const routesUseSplitter = outletRoutes.map(({ route }) =>
          route
            .slice(1, -1)
            .some(
              (point) => fixedByKey.get(pointKey(point))?.kind === "splitter",
            ),
        );
        if (
          routesUseSplitter.some(Boolean) &&
          routesUseSplitter.some((usesSplitter) => !usesSplitter)
        ) {
          fail(
            rowNumber,
            `routes from outlet ${pointKey(outlet)} cannot mix splitter and non-splitter paths in the starter profile`,
          );
        }

        const assignments = outletRoutes.map(() => []);
        if (routesUseSplitter.some(Boolean)) {
          assignments.forEach((assigned) => {
            outlet.queue.forEach((color, emissionIndex) => {
              assigned.push({ color, emissionIndex });
            });
          });
        } else {
          outlet.queue.forEach((color, emissionIndex) => {
            assignments[emissionIndex % outletRoutes.length].push({
              color,
              emissionIndex,
            });
          });
        }

        outletRoutes.forEach(({ route, goal }, outletRouteIndex) => {
          const delivered = assignments[outletRouteIndex].map(
            ({ color: startingColor, emissionIndex }) => {
              let color = startingColor;
              route.slice(1, -1).forEach((point, routeIndex) => {
                const piece = fixedByKey.get(pointKey(point));
                if (piece?.kind === "painter") {
                  color = piece.color;
                } else if (piece?.kind === "splitter") {
                  const next = route[routeIndex + 2];
                  const outputSide = directionBetween(
                    point,
                    next,
                    rowNumber,
                  );
                  color = splitterOutputColor(
                    piece.inputSide,
                    outputSide,
                    color,
                    rowNumber,
                  );
                }
              });
              deliveryTicks.push(route.length + emissionIndex);
              return color;
            },
          );

          if (colorList(delivered) !== colorList(goal.required)) {
            fail(
              rowNumber,
              `route to goal ${pointKey(goal)} delivers ${colorList(delivered) || "no trains"}, but the goal requires ${colorList(goal.required)}`,
            );
          }
        });
      }
    }
    }

    const puzzleHash = contentHash({
      ruleset: RULESET,
      width: 7,
      height: 7,
      pieces,
    });
    const puzzle = {
      schemaVersion: SCHEMA_VERSION,
      id,
      ruleset: RULESET,
      contentHash: puzzleHash,
      title: row.title,
      description: row.description,
      difficulty: row.difficulty,
      tags,
      width: 7,
      height: 7,
      pieces,
      license: LICENSE,
      provenance: provenance(
        row.created_at,
        "puzzle designer",
        `Original clean-room ${row.title} layout authored for OpenTrainyard without copying a Trainyard puzzle, name, solution, art asset, or data record.`,
      ),
    };

    let tracks;
    if (usesExplicitTracks) {
      tracks = parseReferenceTracks(
        referenceTrackSource(referenceTracks, row.slug, rowNumber),
        row.slug,
        rowNumber,
        fixedByKey,
      );
    } else {
      const tracksByCell = new Map();
      for (const route of routes) {
        route.slice(1, -1).forEach((point, routeIndex) => {
          const fixed = fixedByKey.get(pointKey(point));
          if (fixed?.kind === "painter" || fixed?.kind === "splitter") {
            return;
          }
          const previous = route[routeIndex];
          const next = route[routeIndex + 2];
          const segment = canonicalSegment(
            directionBetween(point, previous, rowNumber),
            directionBetween(point, next, rowNumber),
          );
          const key = pointKey(point);
          const track = tracksByCell.get(key) ?? {
            x: point.x,
            y: point.y,
            segments: [],
            active: 0,
          };
          const segmentKey = segment.join(",");
          if (
            !track.segments.some(
              (candidate) => candidate.join(",") === segmentKey,
            )
          ) {
            track.segments.push(segment);
          }
          if (track.segments.length > 2) {
            fail(
              rowNumber,
              `reference routes need more than two segments at ${key}`,
            );
          }
          tracksByCell.set(key, track);
        });
      }
      tracks = [...tracksByCell.values()];
    }
    const solutionHash = contentHash({
      ruleset: RULESET,
      puzzleId: id,
      puzzleHash,
      tracks,
    });
    const solution = {
      schemaVersion: SCHEMA_VERSION,
      id: solutionId,
      ruleset: RULESET,
      contentHash: solutionHash,
      puzzleId: id,
      puzzleHash,
      title: `${row.title} reference solution`,
      tracks,
      outcome: {
        status: "won",
        verification: "engine",
        verifiedAt: row.created_at,
      },
      metrics: {
        trackCells: tracks.length,
        segmentCount: tracks.reduce(
          (total, track) => total + track.segments.length,
          0,
        ),
        ...(usesExplicitTracks
          ? {}
          : { ticks: Math.max(...deliveryTicks) }),
      },
      license: LICENSE,
      provenance: provenance(
        row.created_at,
        "solution author",
        `Original reference solution authored for the clean-room ${row.title} layout.`,
      ),
    };

    return { order, slug: row.slug, puzzle, solution };
  });

  const entries = compiled.map(({ puzzle, solution }) => ({
    puzzleId: puzzle.id,
    puzzleHash: puzzle.contentHash,
    recommendedSolutionId: solution.id,
    recommendedSolutionHash: solution.contentHash,
  }));
  const collection = {
    schemaVersion: SCHEMA_VERSION,
    id: "starter:beginner",
    ruleset: RULESET,
    contentHash: contentHash({ ruleset: RULESET, entries }),
    title: "Starter Yard",
    description:
      "A clean-room introduction to routing trains in OpenTrainyard.",
    tags: ["starter", "beginner"],
    entries,
    license: LICENSE,
    provenance: provenance(
      "2026-07-30T00:00:00-06:00",
      "collection curator",
      "Original OpenTrainyard collection containing only newly authored, clean-room starter content.",
    ),
  };
  const catalog = {
    schemaVersion: SCHEMA_VERSION,
    id: "starter:catalog",
    ruleset: RULESET,
    collection: {
      id: collection.id,
      title: collection.title,
      description: collection.description,
    },
    puzzles: compiled.map(({ puzzle }) => puzzle),
  };

  return { compiled, collection, catalog };
}

function fileRecord(pathname, documentType, id, bytes, fileProvenance) {
  return {
    path: pathname,
    documentType,
    mediaType:
      pathname.endsWith(".csv") ? "text/csv; charset=utf-8" : "application/json",
    id,
    sha256: sha256(bytes),
    byteLength: Buffer.byteLength(bytes),
    license: LICENSE,
    provenance: fileProvenance,
  };
}

export function buildStarterPack(csvText, options = {}) {
  const { compiled, collection, catalog } = compileStarterCatalog(
    csvText,
    options,
  );
  const files = new Map();

  const collectionPath = "collections/beginner.collection.json";
  files.set(collectionPath, jsonBytes(collection));
  const catalogPath = "catalog.json";
  files.set(catalogPath, jsonBytes(catalog));

  for (const { slug, puzzle, solution } of compiled) {
    files.set(`puzzles/${slug}.puzzle.json`, jsonBytes(puzzle));
    files.set(
      `solutions/${slug}.reference.solution.json`,
      jsonBytes(solution),
    );
  }

  const manifestFiles = [
    fileRecord(
      collectionPath,
      "collection",
      collection.id,
      files.get(collectionPath),
      provenance(
        "2026-07-30T00:00:00-06:00",
        "collection curator",
        "Original collection authored for the clean-room OpenTrainyard starter pack.",
      ),
    ),
    fileRecord(
      catalogPath,
      "asset",
      "starter:runtime-catalog",
      files.get(catalogPath),
      provenance(
        "2026-07-30T00:00:00-06:00",
        "catalog generator",
        "Deterministic browser catalog generated from cleared starter puzzle records.",
        "generated",
      ),
    ),
  ];

  for (const { slug, puzzle, solution } of compiled) {
    const puzzlePath = `puzzles/${slug}.puzzle.json`;
    const solutionPath = `solutions/${slug}.reference.solution.json`;
    manifestFiles.push(
      fileRecord(
        puzzlePath,
        "puzzle",
        puzzle.id,
        files.get(puzzlePath),
        provenance(
          puzzle.provenance.createdAt,
          "puzzle designer",
          `Original clean-room ${puzzle.title} puzzle generated from the cleared starter CSV.`,
        ),
      ),
      fileRecord(
        solutionPath,
        "solution",
        solution.id,
        files.get(solutionPath),
        provenance(
          solution.provenance.createdAt,
          "solution author",
          `Original ${puzzle.title} reference solution generated from the cleared starter authoring sources.`,
        ),
      ),
    );
  }

  const manifestProjection = {
    id: "starter:pack",
    version: "1.12.0",
    compatibleRulesets: [RULESET],
    files: manifestFiles,
  };
  const manifest = {
    schemaVersion: SCHEMA_VERSION,
    ...manifestProjection,
    contentHash: contentHash(manifestProjection),
    title: "OpenTrainyard Starter Pack",
    description:
      "Forty-two original clean-room railway puzzles across six chapters, including routing, queued dispatch, confluence, color mixing, painters, scissors, reference solutions, and their generated browser catalog.",
    entryCollectionIds: [collection.id],
    license: LICENSE,
    provenance: provenance(
      "2026-07-30T00:00:00-06:00",
      "pack maintainer",
      "This pack contains only original OpenTrainyard JSON generated from a cleared authoring CSV; no original Trainyard art, audio, puzzle data, or solution data is included.",
    ),
  };
  files.set("manifest.json", jsonBytes(manifest));

  return { files, manifest, collection, catalog, compiled };
}

export async function loadReferenceTrackSidecars(
  csvText,
  {
    directory = referenceTracksRoot,
    read = readFile,
  } = {},
) {
  const rows = parseCsv(csvText);
  const entries = await Promise.all(
    rows.map(async (row, index) => {
      if (row.reference_routes !== EXPLICIT_TRACKS_SENTINEL) return null;
      const rowNumber = index + 2;
      if (!/^[a-z0-9][a-z0-9-]*$/.test(row.slug)) {
        fail(
          rowNumber,
          "slug must contain lowercase letters, digits, or hyphens",
        );
      }
      const pathname = path.join(directory, `${row.slug}.tracks.json`);
      try {
        return [row.slug, await read(pathname)];
      } catch (error) {
        if (error?.code === "ENOENT") {
          fail(
            rowNumber,
            `reference_routes is ${EXPLICIT_TRACKS_SENTINEL}, but reference-tracks/${row.slug}.tracks.json does not exist`,
          );
        }
        throw error;
      }
    }),
  );
  return new Map(entries.filter(Boolean));
}

export async function buildStarterPackFromSources(
  csvText,
  { referenceTracks, referenceTracksDirectory, read } = {},
) {
  const loadedReferenceTracks =
    referenceTracks ??
    (await loadReferenceTrackSidecars(csvText, {
      directory: referenceTracksDirectory ?? referenceTracksRoot,
      read: read ?? readFile,
    }));
  return buildStarterPack(csvText, {
    referenceTracks: loadedReferenceTracks,
  });
}

async function writeStarterPack() {
  let csvText;
  try {
    csvText = await readFile(csvPath, "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") return;
    throw error;
  }

  const { files } = await buildStarterPackFromSources(csvText);
  for (const [directory, suffix] of [
    ["puzzles", ".puzzle.json"],
    ["solutions", ".reference.solution.json"],
  ]) {
    const entries = await readdir(path.join(packRoot, directory), {
      withFileTypes: true,
    });
    for (const entry of entries) {
      const relativePath = `${directory}/${entry.name}`;
      if (
        entry.isFile() &&
        entry.name.endsWith(suffix) &&
        !files.has(relativePath)
      ) {
        await rm(path.join(packRoot, relativePath));
      }
    }
  }
  for (const [relativePath, bytes] of files) {
    await writeFile(path.join(packRoot, relativePath), bytes);
  }
}

const isCommandLine =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCommandLine) {
  await writeStarterPack();
}
