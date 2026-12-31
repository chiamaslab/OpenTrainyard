import type {
  Puzzle,
  PuzzlePiece,
  Side,
  TrainColor,
} from "./engine.ts";

export const LEGACY_INVENTORY_BYTE_LIMIT = 2 * 1024 * 1024;
export const LEGACY_INVENTORY_ROW_LIMIT = 500;
export const LEGACY_INVENTORY_ROW_COUNT = 231;
export const LEGACY_PACK_ID = "local-legacy:trainyard-inventory";
export const LEGACY_PACK_DATABASE_NAME = "opentrainyard-local-legacy";
export const LEGACY_PACK_DATABASE_VERSION = 1;

export const LEGACY_COLLECTION_ORDER = [
  "Regular puzzles",
  "Express puzzles",
  "Bonus puzzles",
] as const;

export type LegacyCategory = (typeof LEGACY_COLLECTION_ORDER)[number];

export type LegacyInventoryRow = {
  name: string;
  solutions_url: string;
  city: string;
  parsed_map: string;
  type_: LegacyCategory;
};

export type LegacyDecodeContext = {
  index: number;
  id: string;
  title: string;
  city: string;
  category: LegacyCategory;
  sourceUrl: string;
};

export type LegacyMapDecoder = (
  parsedMap: string,
  context: LegacyDecodeContext,
) => PuzzlePiece[] | Promise<PuzzlePiece[]>;

export type LocalOnlyLicense = {
  status: "unknown";
  spdxExpression: "NOASSERTION";
  copyrightHolders: string[];
  attribution: string[];
};

export type LocalOnlyProvenance = {
  origin: "imported";
  createdAt: string;
  creators: Array<{
    name: string;
    role: string;
  }>;
  sources: Array<{
    url: string;
    retrievedAt: string;
    sha256: string;
    role: string;
    permissionNote: string;
  }>;
  statement: string;
};

export type LocalLegacyPuzzle = Puzzle & {
  license: LocalOnlyLicense;
  provenance: LocalOnlyProvenance;
  legacyRaw: Array<{
    format: "trainyard-grid@1";
    raw: string;
    rawSha256: string;
    sourceUrl: string;
    sourceId: string;
    retrievedAt: string;
  }>;
  localMetadata: {
    localOnly: true;
    rightsStatus: "unknown";
    category: LegacyCategory;
    city: string;
    solutionsUrl: string;
    inventoryIndex: number;
  };
};

export type LocalLegacyCollection = {
  schemaVersion: 1;
  id: string;
  ruleset: "classic@1";
  contentHash: string;
  title: string;
  description: string;
  entries: Array<{
    puzzleId: string;
    puzzleHash: string;
  }>;
  license: LocalOnlyLicense;
  provenance: LocalOnlyProvenance;
  localOnly: true;
};

export type LocalLegacyPack = {
  schemaVersion: 1;
  id: typeof LEGACY_PACK_ID;
  version: "1.0.0-local";
  contentHash: string;
  title: string;
  description: string;
  compatibleRulesets: ["classic@1"];
  entryCollectionIds: string[];
  sourceSha256: string;
  importedAt: string;
  localOnly: true;
  license: LocalOnlyLicense;
  provenance: LocalOnlyProvenance;
};

export type LegacyPackCounts = {
  bytes: number;
  rows: number;
  puzzles: number;
  collections: number;
  byCategory: Record<LegacyCategory, number>;
};

export type LegacyPackPreview = {
  pack: LocalLegacyPack;
  puzzles: LocalLegacyPuzzle[];
  collections: LocalLegacyCollection[];
  counts: LegacyPackCounts;
  warnings: string[];
};

export type InstalledLegacyPack = LegacyPackPreview;

export interface LegacyPackRepository {
  readonly storage: "indexeddb" | "memory";
  readonly persistent: boolean;
  readonly warning?: string;
  install(preview: LegacyPackPreview): Promise<InstalledLegacyPack>;
  load(packId?: string): Promise<InstalledLegacyPack | null>;
  remove(packId?: string): Promise<boolean>;
  close(): void;
}

export class LegacyPackImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LegacyPackImportError";
  }
}

export class LegacyPackStorageError extends Error {
  readonly cause?: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = "LegacyPackStorageError";
    this.cause = cause;
  }
}

const CATEGORY_COUNTS: Record<LegacyCategory, number> = {
  "Regular puzzles": 98,
  "Express puzzles": 68,
  "Bonus puzzles": 65,
};

const COLLECTION_DETAILS: Record<
  LegacyCategory,
  { id: string; title: string; description: string }
> = {
  "Regular puzzles": {
    id: "local-legacy:regular",
    title: "Legacy Regular Puzzles",
    description:
      "Locally imported regular puzzles with unresolved redistribution rights.",
  },
  "Express puzzles": {
    id: "local-legacy:express",
    title: "Legacy Express Puzzles",
    description:
      "Locally imported express puzzles with unresolved redistribution rights.",
  },
  "Bonus puzzles": {
    id: "local-legacy:bonus",
    title: "Legacy Bonus Puzzles",
    description:
      "Locally imported bonus puzzles with unresolved redistribution rights.",
  },
};

const RETAINED_FIELDS = new Set([
  "name",
  "solutions_url",
  "city",
  "parsed_map",
  "type_",
]);
const SIDES: Side[] = ["top", "right", "bottom", "left"];
const COLORS: TrainColor[] = [
  "red",
  "blue",
  "yellow",
  "orange",
  "green",
  "purple",
  "brown",
];
const CANONICAL_SIDE_RANK: Record<Side, number> = {
  left: 0,
  top: 1,
  bottom: 2,
  right: 3,
};

const SHA256_CONSTANTS = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b,
  0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
  0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7,
  0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152,
  0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
  0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819,
  0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08,
  0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f,
  0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function rotateRight(value: number, amount: number): number {
  return (value >>> amount) | (value << (32 - amount));
}

function fallbackSha256Hex(bytes: Uint8Array): string {
  const paddedLength = Math.ceil((bytes.byteLength + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(bytes);
  padded[bytes.byteLength] = 0x80;

  const view = new DataView(padded.buffer);
  const bitLength = bytes.byteLength * 8;
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x1_0000_0000));
  view.setUint32(paddedLength - 4, bitLength >>> 0);

  const hash = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const words = new Uint32Array(64);

  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let index = 0; index < 16; index += 1) {
      words[index] = view.getUint32(offset + index * 4);
    }
    for (let index = 16; index < 64; index += 1) {
      const before15 = words[index - 15];
      const before2 = words[index - 2];
      const sigma0 =
        rotateRight(before15, 7) ^
        rotateRight(before15, 18) ^
        (before15 >>> 3);
      const sigma1 =
        rotateRight(before2, 17) ^
        rotateRight(before2, 19) ^
        (before2 >>> 10);
      words[index] =
        (words[index - 16] + sigma0 + words[index - 7] + sigma1) >>> 0;
    }

    let a = hash[0];
    let b = hash[1];
    let c = hash[2];
    let d = hash[3];
    let e = hash[4];
    let f = hash[5];
    let g = hash[6];
    let h = hash[7];

    for (let index = 0; index < 64; index += 1) {
      const sigma1 =
        rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
      const choose = (e & f) ^ (~e & g);
      const first =
        (h + sigma1 + choose + SHA256_CONSTANTS[index] + words[index]) >>> 0;
      const sigma0 =
        rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const second = (sigma0 + majority) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + first) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (first + second) >>> 0;
    }

    hash[0] = (hash[0] + a) >>> 0;
    hash[1] = (hash[1] + b) >>> 0;
    hash[2] = (hash[2] + c) >>> 0;
    hash[3] = (hash[3] + d) >>> 0;
    hash[4] = (hash[4] + e) >>> 0;
    hash[5] = (hash[5] + f) >>> 0;
    hash[6] = (hash[6] + g) >>> 0;
    hash[7] = (hash[7] + h) >>> 0;
  }

  return [...hash]
    .map((word) => word.toString(16).padStart(8, "0"))
    .join("");
}

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Computes SHA-256 without requiring a secure browser context. Passing `null`
 * forces the bundled fallback, which keeps tailnet HTTP imports functional.
 */
export async function sha256(
  bytes: Uint8Array,
  subtleCrypto: SubtleCrypto | null | undefined = globalThis.crypto?.subtle,
): Promise<string> {
  if (subtleCrypto) {
    try {
      const copy = Uint8Array.from(bytes);
      const digest = await subtleCrypto.digest("SHA-256", copy.buffer);
      return `sha256:${bytesToHex(new Uint8Array(digest))}`;
    } catch {
      // Some browsers expose SubtleCrypto but disable it on insecure origins.
    }
  }
  return `sha256:${fallbackSha256Hex(bytes)}`;
}

export function canonicalJson(value: unknown): string {
  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "string"
  ) {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError("Canonical JSON does not support non-finite numbers.");
    }
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (!isRecord(value)) {
    throw new TypeError("Canonical JSON supports JSON values only.");
  }
  return `{${Object.keys(value)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
    .join(",")}}`;
}

async function hashJson(
  value: unknown,
  subtleCrypto: SubtleCrypto | null | undefined,
): Promise<string> {
  return sha256(new TextEncoder().encode(canonicalJson(value)), subtleCrypto);
}

function requireBoundedString(
  value: unknown,
  field: string,
  rowNumber: number,
  maximum: number,
  allowNewlines = false,
): string {
  if (
    typeof value !== "string" ||
    value.length < 1 ||
    value.length > maximum
  ) {
    throw new LegacyPackImportError(
      `Row ${rowNumber} field "${field}" must be a string of 1..${maximum} characters.`,
    );
  }
  const containsForbiddenControl = [...value].some((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    if (codePoint === 127) return true;
    if (codePoint > 31) return false;
    return !(
      allowNewlines &&
      (codePoint === 9 || codePoint === 10 || codePoint === 13)
    );
  });
  if (containsForbiddenControl) {
    throw new LegacyPackImportError(
      `Row ${rowNumber} field "${field}" contains a control character.`,
    );
  }
  return value;
}

function requireSolutionsUrl(value: unknown, rowNumber: number): string {
  const text = requireBoundedString(
    value,
    "solutions_url",
    rowNumber,
    300,
  );
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new LegacyPackImportError(
      `Row ${rowNumber} field "solutions_url" is not a valid URL.`,
    );
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !["trainyard.ca", "www.trainyard.ca"].includes(
      url.hostname.toLowerCase(),
    ) ||
    !/^\/solutions\/[A-Za-z0-9_-]+\/?$/.test(url.pathname) ||
    url.username ||
    url.password ||
    url.port ||
    url.search ||
    url.hash
  ) {
    throw new LegacyPackImportError(
      `Row ${rowNumber} field "solutions_url" is not a known Trainyard solution URL.`,
    );
  }
  return text;
}

function parseInventory(bytes: Uint8Array): {
  rows: LegacyInventoryRow[];
  ignoredFields: string[];
} {
  if (!(bytes instanceof Uint8Array)) {
    throw new LegacyPackImportError(
      "Choose a JSON file and pass its bytes as a Uint8Array.",
    );
  }
  if (bytes.byteLength === 0) {
    throw new LegacyPackImportError("The selected JSON file is empty.");
  }
  if (bytes.byteLength > LEGACY_INVENTORY_BYTE_LIMIT) {
    throw new LegacyPackImportError(
      `The selected JSON file exceeds the ${LEGACY_INVENTORY_BYTE_LIMIT}-byte limit.`,
    );
  }

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new LegacyPackImportError(
      "The selected inventory must be valid UTF-8 JSON.",
    );
  }

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new LegacyPackImportError(
      "The selected inventory is not valid JSON.",
    );
  }
  if (!Array.isArray(value)) {
    throw new LegacyPackImportError(
      "The legacy inventory must be a root JSON array.",
    );
  }
  if (value.length > LEGACY_INVENTORY_ROW_LIMIT) {
    throw new LegacyPackImportError(
      `The legacy inventory exceeds the ${LEGACY_INVENTORY_ROW_LIMIT}-row safety limit.`,
    );
  }
  if (value.length !== LEGACY_INVENTORY_ROW_COUNT) {
    throw new LegacyPackImportError(
      `Expected the known ${LEGACY_INVENTORY_ROW_COUNT}-row legacy inventory; found ${value.length} rows.`,
    );
  }

  const ignoredFields = new Set<string>();
  const rows = value.map((candidate, index): LegacyInventoryRow => {
    const rowNumber = index + 1;
    if (!isRecord(candidate)) {
      throw new LegacyPackImportError(`Row ${rowNumber} must be an object.`);
    }
    for (const key of Object.keys(candidate)) {
      if (!RETAINED_FIELDS.has(key)) ignoredFields.add(key);
    }
    const category = requireBoundedString(
      candidate.type_,
      "type_",
      rowNumber,
      40,
    );
    if (!LEGACY_COLLECTION_ORDER.includes(category as LegacyCategory)) {
      throw new LegacyPackImportError(
        `Row ${rowNumber} has unsupported category "${category}".`,
      );
    }
    return {
      name: requireBoundedString(candidate.name, "name", rowNumber, 120),
      solutions_url: requireSolutionsUrl(candidate.solutions_url, rowNumber),
      city: requireBoundedString(candidate.city, "city", rowNumber, 120),
      parsed_map: requireBoundedString(
        candidate.parsed_map,
        "parsed_map",
        rowNumber,
        16_384,
        true,
      ),
      type_: category as LegacyCategory,
    };
  });

  const names = new Set<string>();
  const urls = new Set<string>();
  const counts = Object.fromEntries(
    LEGACY_COLLECTION_ORDER.map((category) => [category, 0]),
  ) as Record<LegacyCategory, number>;
  rows.forEach((row, index) => {
    const rowNumber = index + 1;
    if (names.has(row.name)) {
      throw new LegacyPackImportError(
        `Row ${rowNumber} repeats puzzle name "${row.name}".`,
      );
    }
    if (urls.has(row.solutions_url)) {
      throw new LegacyPackImportError(
        `Row ${rowNumber} repeats solution URL "${row.solutions_url}".`,
      );
    }
    names.add(row.name);
    urls.add(row.solutions_url);
    counts[row.type_] += 1;
  });
  for (const category of LEGACY_COLLECTION_ORDER) {
    if (counts[category] !== CATEGORY_COUNTS[category]) {
      throw new LegacyPackImportError(
        `Expected ${CATEGORY_COUNTS[category]} ${category}; found ${counts[category]}.`,
      );
    }
  }

  return { rows, ignoredFields: [...ignoredFields].sort() };
}

function safeSlug(sourceUrl: string): string {
  const pathName = new URL(sourceUrl).pathname.split("/").filter(Boolean).at(-1);
  const slug = (pathName ?? "puzzle")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return slug || "puzzle";
}

function hasOnlyKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function isSide(value: unknown): value is Side {
  return SIDES.includes(value as Side);
}

function isColor(value: unknown): value is TrainColor {
  return COLORS.includes(value as TrainColor);
}

function isCoordinate(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 6;
}

function requireColorList(
  value: unknown,
  description: string,
): TrainColor[] {
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > 12 ||
    !value.every(isColor)
  ) {
    throw new LegacyPackImportError(
      `${description} must contain 1..12 supported train colors.`,
    );
  }
  return [...value];
}

function canonicalPiece(value: unknown, description: string): PuzzlePiece {
  if (
    !isRecord(value) ||
    !isCoordinate(value.x) ||
    !isCoordinate(value.y) ||
    typeof value.kind !== "string"
  ) {
    throw new LegacyPackImportError(
      `${description} returned an invalid fixed piece.`,
    );
  }
  const point = { x: value.x, y: value.y };

  if (
    value.kind === "outlet" &&
    hasOnlyKeys(value, ["kind", "x", "y", "direction", "queue"]) &&
    isSide(value.direction)
  ) {
    return {
      kind: "outlet",
      ...point,
      direction: value.direction,
      queue: requireColorList(value.queue, `${description} outlet queue`),
    };
  }
  if (
    value.kind === "goal" &&
    hasOnlyKeys(value, ["kind", "x", "y", "acceptedSides", "required"]) &&
    Array.isArray(value.acceptedSides) &&
    value.acceptedSides.length >= 1 &&
    value.acceptedSides.length <= 4 &&
    value.acceptedSides.every(isSide) &&
    new Set(value.acceptedSides).size === value.acceptedSides.length
  ) {
    return {
      kind: "goal",
      ...point,
      acceptedSides: [...value.acceptedSides].sort(
        (left, right) => SIDES.indexOf(left) - SIDES.indexOf(right),
      ),
      required: requireColorList(
        value.required,
        `${description} goal requirements`,
      ),
    };
  }
  if (
    value.kind === "rock" &&
    hasOnlyKeys(value, ["kind", "x", "y"])
  ) {
    return { kind: "rock", ...point };
  }
  if (
    value.kind === "painter" &&
    hasOnlyKeys(value, ["kind", "x", "y", "segment", "color"]) &&
    Array.isArray(value.segment) &&
    value.segment.length === 2 &&
    isSide(value.segment[0]) &&
    isSide(value.segment[1]) &&
    value.segment[0] !== value.segment[1] &&
    isColor(value.color)
  ) {
    const segmentSides: [Side, Side] = [
      value.segment[0],
      value.segment[1],
    ];
    const segment = segmentSides.sort(
      (left, right) =>
        CANONICAL_SIDE_RANK[left] - CANONICAL_SIDE_RANK[right],
    );
    return { kind: "painter", ...point, segment, color: value.color };
  }
  if (
    value.kind === "splitter" &&
    hasOnlyKeys(value, ["kind", "x", "y", "inputSide"]) &&
    isSide(value.inputSide)
  ) {
    return { kind: "splitter", ...point, inputSide: value.inputSide };
  }

  throw new LegacyPackImportError(
    `${description} returned a non-canonical or unsupported fixed piece.`,
  );
}

function canonicalPieces(value: unknown, description: string): PuzzlePiece[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > 49) {
    throw new LegacyPackImportError(
      `${description} must return an array of 2..49 canonical fixed pieces.`,
    );
  }
  const pieces = value
    .map((piece) => canonicalPiece(piece, description))
    .sort((left, right) => left.y - right.y || left.x - right.x);
  const positions = pieces.map(({ x, y }) => `${x},${y}`);
  if (new Set(positions).size !== positions.length) {
    throw new LegacyPackImportError(
      `${description} placed more than one fixed piece in a cell.`,
    );
  }
  if (!pieces.some(({ kind }) => kind === "outlet")) {
    throw new LegacyPackImportError(
      `${description} did not return an outlet.`,
    );
  }
  if (!pieces.some(({ kind }) => kind === "goal")) {
    throw new LegacyPackImportError(`${description} did not return a goal.`);
  }
  return pieces;
}

function localLicense(): LocalOnlyLicense {
  return {
    status: "unknown",
    spdxExpression: "NOASSERTION",
    copyrightHolders: [],
    attribution: [],
  };
}

function localProvenance(
  importedAt: string,
  sourceUrl: string,
  sourceSha256: string,
  role: string,
  statement: string,
): LocalOnlyProvenance {
  return {
    origin: "imported",
    createdAt: importedAt,
    creators: [{ name: "Unknown", role }],
    sources: [
      {
        url: sourceUrl,
        retrievedAt: importedAt,
        sha256: sourceSha256,
        role: "legacy inventory reference",
        permissionNote:
          "Imported from a user-selected local file; redistribution rights are not established.",
      },
    ],
    statement,
  };
}

function validateImportedAt(value: string): string {
  if (
    Number.isNaN(Date.parse(value)) ||
    !/^\d{4}-\d{2}-\d{2}T/.test(value)
  ) {
    throw new LegacyPackImportError(
      "The import timestamp must be an RFC 3339 date-time.",
    );
  }
  return value;
}

export type LegacyPreviewOptions = {
  importedAt?: string;
  subtleCrypto?: SubtleCrypto | null;
};

/**
 * Parses bytes selected by the user and builds an install preview. This module
 * intentionally exposes no URL loader and never downloads referenced images.
 */
export async function previewLegacyInventory(
  bytes: Uint8Array,
  decodeParsedMap: LegacyMapDecoder,
  options: LegacyPreviewOptions = {},
): Promise<LegacyPackPreview> {
  if (typeof decodeParsedMap !== "function") {
    throw new LegacyPackImportError(
      "A legacy parsed_map decoder callback is required.",
    );
  }
  const importedAt = validateImportedAt(
    options.importedAt ?? new Date().toISOString(),
  );
  const subtleCrypto =
    options.subtleCrypto === undefined
      ? globalThis.crypto?.subtle
      : options.subtleCrypto;
  const { rows, ignoredFields } = parseInventory(bytes);
  const sourceSha256 = await sha256(bytes, subtleCrypto);
  const puzzles: LocalLegacyPuzzle[] = [];

  for (const [index, row] of rows.entries()) {
    const urlSha256 = await sha256(
      new TextEncoder().encode(row.solutions_url),
      subtleCrypto,
    );
    const id = `legacy:trainyard:${safeSlug(row.solutions_url)}-${urlSha256.slice(7, 19)}`;
    const context: LegacyDecodeContext = {
      index,
      id,
      title: row.name,
      city: row.city,
      category: row.type_,
      sourceUrl: row.solutions_url,
    };
    let decoded: PuzzlePiece[];
    try {
      decoded = await decodeParsedMap(row.parsed_map, context);
    } catch (error) {
      const reason =
        error instanceof Error && error.message
          ? `: ${error.message}`
          : "";
      throw new LegacyPackImportError(
        `Could not decode row ${index + 1} "${row.name}"${reason}`,
      );
    }
    const pieces = canonicalPieces(
      decoded,
      `Decoder for row ${index + 1} "${row.name}"`,
    );
    const contentHash = await hashJson(
      {
        ruleset: "classic@1",
        width: 7,
        height: 7,
        pieces,
      },
      subtleCrypto,
    );
    const rawSha256 = await sha256(
      new TextEncoder().encode(row.parsed_map),
      subtleCrypto,
    );
    const sourceId = new URL(row.solutions_url).pathname
      .split("/")
      .filter(Boolean)
      .at(-1) as string;

    puzzles.push({
      schemaVersion: 1,
      id,
      ruleset: "classic@1",
      contentHash,
      title: row.name,
      description: `${row.city}. Locally imported legacy puzzle.`,
      difficulty: "unrated",
      tags: ["legacy", row.type_.split(" ")[0].toLowerCase()],
      width: 7,
      height: 7,
      pieces,
      license: localLicense(),
      provenance: localProvenance(
        importedAt,
        row.solutions_url,
        rawSha256,
        "puzzle author",
        "This puzzle was decoded from a user-selected local legacy inventory. Its authorship and redistribution license are unresolved.",
      ),
      legacyRaw: [
        {
          format: "trainyard-grid@1",
          raw: row.parsed_map,
          rawSha256,
          sourceUrl: row.solutions_url,
          sourceId,
          retrievedAt: importedAt,
        },
      ],
      localMetadata: {
        localOnly: true,
        rightsStatus: "unknown",
        category: row.type_,
        city: row.city,
        solutionsUrl: row.solutions_url,
        inventoryIndex: index,
      },
    });
  }

  const byCategory = Object.fromEntries(
    LEGACY_COLLECTION_ORDER.map((category) => [
      category,
      puzzles.filter(
        (puzzle) => puzzle.localMetadata.category === category,
      ).length,
    ]),
  ) as Record<LegacyCategory, number>;
  const collections: LocalLegacyCollection[] = [];
  for (const category of LEGACY_COLLECTION_ORDER) {
    const detail = COLLECTION_DETAILS[category];
    const entries = puzzles
      .filter((puzzle) => puzzle.localMetadata.category === category)
      .map((puzzle) => ({
        puzzleId: puzzle.id,
        puzzleHash: puzzle.contentHash,
      }));
    const contentHash = await hashJson(
      { ruleset: "classic@1", entries },
      subtleCrypto,
    );
    collections.push({
      schemaVersion: 1,
      id: detail.id,
      ruleset: "classic@1",
      contentHash,
      title: detail.title,
      description: detail.description,
      entries,
      license: localLicense(),
      provenance: localProvenance(
        importedAt,
        "https://www.trainyard.ca/solutions",
        sourceSha256,
        "collection curator",
        `This ordered ${category} collection was reconstructed locally from a user-selected inventory.`,
      ),
      localOnly: true,
    });
  }

  const packContentHash = await hashJson(
    {
      id: LEGACY_PACK_ID,
      sourceSha256,
      puzzles: puzzles.map(({ id, contentHash }) => ({ id, contentHash })),
      collections: collections.map(({ id, contentHash }) => ({
        id,
        contentHash,
      })),
    },
    subtleCrypto,
  );
  const pack: LocalLegacyPack = {
    schemaVersion: 1,
    id: LEGACY_PACK_ID,
    version: "1.0.0-local",
    contentHash: packContentHash,
    title: "Trainyard Legacy Inventory (Local)",
    description:
      "A user-installed compatibility pack retained only in this browser.",
    compatibleRulesets: ["classic@1"],
    entryCollectionIds: collections.map(({ id }) => id),
    sourceSha256,
    importedAt,
    localOnly: true,
    license: localLicense(),
    provenance: localProvenance(
      importedAt,
      "https://www.trainyard.ca/solutions",
      sourceSha256,
      "pack curator",
      "This compatibility pack was generated locally from a user-selected inventory. It is not bundled with OpenTrainyard.",
    ),
  };
  const warnings = [
    "Rights are unknown (NOASSERTION). This compatibility pack is local-only and must not be redistributed.",
  ];
  if (ignoredFields.length > 0) {
    warnings.push(
      `Ignored non-gameplay fields: ${ignoredFields.join(", ")}. Remote images were not fetched or stored.`,
    );
  } else {
    warnings.push(
      "Only the five bounded gameplay inventory fields were retained; no remote images were fetched.",
    );
  }

  return {
    pack,
    puzzles,
    collections,
    counts: {
      bytes: bytes.byteLength,
      rows: rows.length,
      puzzles: puzzles.length,
      collections: collections.length,
      byCategory,
    },
    warnings,
  };
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function assertInstallable(preview: LegacyPackPreview): void {
  if (
    !isRecord(preview) ||
    preview.pack?.id !== LEGACY_PACK_ID ||
    preview.pack.localOnly !== true ||
    preview.pack.license?.status !== "unknown" ||
    preview.pack.license?.spdxExpression !== "NOASSERTION" ||
    preview.puzzles?.length !== LEGACY_INVENTORY_ROW_COUNT ||
    preview.collections?.length !== LEGACY_COLLECTION_ORDER.length
  ) {
    throw new LegacyPackStorageError(
      "The legacy pack preview is incomplete or is not marked local-only.",
    );
  }
}

class MemoryLegacyPackRepository implements LegacyPackRepository {
  readonly storage = "memory";
  readonly persistent = false;
  readonly warning =
    "IndexedDB is unavailable. This in-memory pack will disappear when the page reloads.";
  readonly #packs = new Map<string, InstalledLegacyPack>();

  async install(preview: LegacyPackPreview): Promise<InstalledLegacyPack> {
    assertInstallable(preview);
    const installed = cloneJson(preview);
    this.#packs.set(installed.pack.id, installed);
    return cloneJson(installed);
  }

  async load(
    packId: string = LEGACY_PACK_ID,
  ): Promise<InstalledLegacyPack | null> {
    const installed = this.#packs.get(packId);
    return installed ? cloneJson(installed) : null;
  }

  async remove(packId: string = LEGACY_PACK_ID): Promise<boolean> {
    return this.#packs.delete(packId);
  }

  close(): void {}
}

export function createMemoryLegacyPackRepository(): LegacyPackRepository {
  return new MemoryLegacyPackRepository();
}

type StoredPack = {
  id: string;
  snapshot: InstalledLegacyPack;
};

function requestResult<T>(request: IDBRequest<T>, operation: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new LegacyPackStorageError(
          `The local legacy pack could not be ${operation}.`,
          request.error,
        ),
      );
  });
}

function transactionComplete(
  transaction: IDBTransaction,
  operation: string,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () =>
      reject(
        new LegacyPackStorageError(
          `The local legacy pack ${operation} was rolled back.`,
          transaction.error,
        ),
      );
    transaction.onerror = () => {
      // The abort event carries the final, atomic transaction outcome.
    };
  });
}

class IndexedDbLegacyPackRepository implements LegacyPackRepository {
  readonly storage = "indexeddb";
  readonly persistent = true;
  readonly #database: IDBDatabase;

  constructor(database: IDBDatabase) {
    this.#database = database;
  }

  async install(preview: LegacyPackPreview): Promise<InstalledLegacyPack> {
    assertInstallable(preview);
    const installed = cloneJson(preview);
    try {
      const transaction = this.#database.transaction(
        "legacyPacks",
        "readwrite",
      );
      const completed = transactionComplete(transaction, "install");
      transaction.objectStore("legacyPacks").put({
        id: installed.pack.id,
        snapshot: installed,
      } satisfies StoredPack);
      await completed;
      return cloneJson(installed);
    } catch (error) {
      if (error instanceof LegacyPackStorageError) throw error;
      throw new LegacyPackStorageError(
        "The local legacy pack could not be installed.",
        error,
      );
    }
  }

  async load(
    packId: string = LEGACY_PACK_ID,
  ): Promise<InstalledLegacyPack | null> {
    try {
      const transaction = this.#database.transaction(
        "legacyPacks",
        "readonly",
      );
      const completed = transactionComplete(transaction, "load");
      const stored = await requestResult(
        transaction.objectStore("legacyPacks").get(packId) as IDBRequest<
          StoredPack | undefined
        >,
        "loaded",
      );
      await completed;
      return stored ? cloneJson(stored.snapshot) : null;
    } catch (error) {
      if (error instanceof LegacyPackStorageError) throw error;
      throw new LegacyPackStorageError(
        "The local legacy pack could not be loaded.",
        error,
      );
    }
  }

  async remove(packId: string = LEGACY_PACK_ID): Promise<boolean> {
    try {
      const transaction = this.#database.transaction(
        "legacyPacks",
        "readwrite",
      );
      const completed = transactionComplete(transaction, "removal");
      const store = transaction.objectStore("legacyPacks");
      const countRequest = store.count(packId);
      store.delete(packId);
      const existed = await requestResult(
        countRequest,
        "checked before removal",
      );
      await completed;
      return existed > 0;
    } catch (error) {
      if (error instanceof LegacyPackStorageError) throw error;
      throw new LegacyPackStorageError(
        "The local legacy pack could not be removed.",
        error,
      );
    }
  }

  close(): void {
    this.#database.close();
  }
}

export type OpenLegacyPackRepositoryOptions = {
  indexedDBFactory?: IDBFactory | null;
  databaseName?: string;
  fallback?: "error" | "memory";
};

async function openIndexedDb(
  factory: IDBFactory,
  databaseName: string,
): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false;
    const request = factory.open(
      databaseName,
      LEGACY_PACK_DATABASE_VERSION,
    );
    const rejectOnce = (error: LegacyPackStorageError) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("legacyPacks")) {
        request.result.createObjectStore("legacyPacks", { keyPath: "id" });
      }
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      if (settled) {
        database.close();
        return;
      }
      settled = true;
      resolve(database);
    };
    request.onerror = () =>
      rejectOnce(
        new LegacyPackStorageError(
          "IndexedDB could not open the local legacy-pack database.",
          request.error,
        ),
      );
    request.onblocked = () =>
      rejectOnce(
        new LegacyPackStorageError(
          "IndexedDB upgrade is blocked by another OpenTrainyard tab.",
        ),
      );
  });
}

/**
 * Opens persistent v1 storage. Memory fallback is opt-in because it is
 * temporary and must never be mistaken for an installed offline pack.
 */
export async function openLegacyPackRepository(
  options: OpenLegacyPackRepositoryOptions = {},
): Promise<LegacyPackRepository> {
  const factory =
    options.indexedDBFactory === undefined
      ? globalThis.indexedDB
      : options.indexedDBFactory;
  if (!factory) {
    if (options.fallback === "memory") {
      return createMemoryLegacyPackRepository();
    }
    throw new LegacyPackStorageError(
      "IndexedDB is unavailable, so the local legacy pack was not installed. A temporary in-memory repository must be requested explicitly.",
    );
  }
  try {
    const database = await openIndexedDb(
      factory,
      options.databaseName ?? LEGACY_PACK_DATABASE_NAME,
    );
    return new IndexedDbLegacyPackRepository(database);
  } catch (error) {
    if (options.fallback === "memory") {
      return createMemoryLegacyPackRepository();
    }
    if (error instanceof LegacyPackStorageError) throw error;
    throw new LegacyPackStorageError(
      "IndexedDB could not initialize local legacy-pack storage.",
      error,
    );
  }
}
