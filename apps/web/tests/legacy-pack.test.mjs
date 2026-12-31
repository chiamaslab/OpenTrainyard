import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import {
  LEGACY_COLLECTION_ORDER,
  LEGACY_INVENTORY_BYTE_LIMIT,
  LEGACY_PACK_ID,
  LegacyPackImportError,
  LegacyPackStorageError,
  canonicalJson,
  createMemoryLegacyPackRepository,
  openLegacyPackRepository,
  previewLegacyInventory,
  sha256,
} from "../app/legacyPack.ts";

const importedAt = "2026-07-30T12:34:56.000Z";
const categoryCounts = [
  ["Regular puzzles", 98],
  ["Express puzzles", 68],
  ["Bonus puzzles", 65],
];

function syntheticRows() {
  const rows = [];
  for (const [category, count] of categoryCounts) {
    for (let categoryIndex = 0; categoryIndex < count; categoryIndex += 1) {
      const index = rows.length;
      rows.push({
        local_filename_map: `Synthetic ${index}.png`,
        name: `Synthetic ${index}`,
        solutions_url: `http://www.trainyard.ca/solutions/synthetic${String(index).padStart(3, "0")}`,
        city: `Synthetic City ${index % 4}`,
        parsed_map: `synthetic-map-${index}`,
        type_: category,
        trackCount: "Best track count: 1+0",
        big_image_url: `https://cdn.example.invalid/large-${index}.png`,
        thumb: `https://cdn.example.invalid/thumb-${index}.png`,
        to_include_in_game: true,
      });
    }
  }
  return rows;
}

function bytesFor(value) {
  return new TextEncoder().encode(JSON.stringify(value));
}

function decodeSynthetic(_parsedMap, context) {
  assert.equal(context.title, `Synthetic ${context.index}`);
  return [
    {
      kind: "goal",
      x: 4,
      y: 5,
      acceptedSides: ["top"],
      required: ["blue", "yellow"],
    },
    {
      kind: "outlet",
      x: 2,
      y: 1,
      direction: "bottom",
      queue: ["blue", "yellow"],
    },
  ];
}

test("SHA-256 fallback matches standard vectors without SubtleCrypto", async () => {
  for (const input of ["", "abc", "OpenTrainyard 🚂"]) {
    const bytes = new TextEncoder().encode(input);
    const expected = createHash("sha256").update(bytes).digest("hex");
    assert.equal(await sha256(bytes, null), `sha256:${expected}`);
  }
});

test("canonical JSON sorts object keys but preserves meaningful array order", () => {
  assert.equal(
    canonicalJson({ z: [2, 1], a: { d: true, c: null } }),
    '{"a":{"c":null,"d":true},"z":[2,1]}',
  );
});

test("previews the known 231-row profile as three ordered local-only collections", async () => {
  const rows = syntheticRows();
  const bytes = bytesFor(rows);
  const preview = await previewLegacyInventory(bytes, decodeSynthetic, {
    importedAt,
    subtleCrypto: null,
  });

  assert.equal(preview.pack.id, LEGACY_PACK_ID);
  assert.equal(preview.pack.localOnly, true);
  assert.equal(preview.pack.license.status, "unknown");
  assert.equal(preview.pack.license.spdxExpression, "NOASSERTION");
  assert.match(preview.pack.sourceSha256, /^sha256:[0-9a-f]{64}$/);
  assert.match(preview.pack.contentHash, /^sha256:[0-9a-f]{64}$/);
  assert.deepEqual(preview.counts, {
    bytes: bytes.byteLength,
    rows: 231,
    puzzles: 231,
    collections: 3,
    byCategory: {
      "Regular puzzles": 98,
      "Express puzzles": 68,
      "Bonus puzzles": 65,
    },
  });
  assert.deepEqual(
    preview.collections.map(({ title }) => title),
    [
      "Legacy Regular Puzzles",
      "Legacy Express Puzzles",
      "Legacy Bonus Puzzles",
    ],
  );
  assert.deepEqual(
    preview.collections.map(({ id }) => id),
    preview.pack.entryCollectionIds,
  );
  assert.deepEqual(
    preview.collections.map(({ entries }) => entries.length),
    [98, 68, 65],
  );

  const firstPuzzle = preview.puzzles[0];
  assert.match(
    firstPuzzle.id,
    /^legacy:trainyard:synthetic000-[0-9a-f]{12}$/,
  );
  assert.match(firstPuzzle.contentHash, /^sha256:[0-9a-f]{64}$/);
  assert.deepEqual(
    firstPuzzle.pieces.map(({ kind }) => kind),
    ["outlet", "goal"],
  );
  assert.equal(firstPuzzle.localMetadata.inventoryIndex, 0);
  assert.equal(firstPuzzle.localMetadata.localOnly, true);
  assert.equal(firstPuzzle.license.spdxExpression, "NOASSERTION");
  assert.equal(firstPuzzle.legacyRaw[0].raw, "synthetic-map-0");
  assert.equal(
    preview.collections[0].entries[0].puzzleId,
    firstPuzzle.id,
  );

  assert.ok(
    preview.warnings.some(
      (warning) =>
        warning.includes("NOASSERTION") && warning.includes("local-only"),
    ),
  );
  assert.ok(
    preview.warnings.some(
      (warning) =>
        warning.includes("big_image_url") &&
        warning.includes("not fetched or stored"),
    ),
  );
  assert.equal(
    JSON.stringify({
      pack: preview.pack,
      puzzles: preview.puzzles,
      collections: preview.collections,
    }).includes("cdn.example.invalid"),
    false,
  );

  const repeated = await previewLegacyInventory(bytes, decodeSynthetic, {
    importedAt,
    subtleCrypto: null,
  });
  assert.deepEqual(
    repeated.puzzles.map(({ id, contentHash }) => ({ id, contentHash })),
    preview.puzzles.map(({ id, contentHash }) => ({ id, contentHash })),
  );
  assert.deepEqual(
    repeated.collections.map(({ id, contentHash }) => ({ id, contentHash })),
    preview.collections.map(({ id, contentHash }) => ({ id, contentHash })),
  );
  assert.equal(repeated.pack.contentHash, preview.pack.contentHash);
  assert.deepEqual(
    LEGACY_COLLECTION_ORDER,
    ["Regular puzzles", "Express puzzles", "Bonus puzzles"],
  );
});

test("rejects non-profile JSON before invoking the decoder", async () => {
  let decoderCalls = 0;
  const decoder = () => {
    decoderCalls += 1;
    return decodeSynthetic("", {
      index: 0,
      id: "legacy:trainyard:test",
      title: "Synthetic 0",
      city: "Test",
      category: "Regular puzzles",
      sourceUrl: "http://www.trainyard.ca/solutions/test",
    });
  };

  await assert.rejects(
    previewLegacyInventory(bytesFor({ rows: [] }), decoder),
    /root JSON array/,
  );
  await assert.rejects(
    previewLegacyInventory(bytesFor(syntheticRows().slice(0, 230)), decoder),
    /Expected the known 231-row legacy inventory; found 230/,
  );

  const wrongCategory = syntheticRows();
  wrongCategory[0].type_ = "Express puzzles";
  await assert.rejects(
    previewLegacyInventory(bytesFor(wrongCategory), decoder),
    /Expected 98 Regular puzzles; found 97/,
  );

  const wrongHost = syntheticRows();
  wrongHost[0].solutions_url =
    "https://tracking.example.invalid/solutions/synthetic000";
  await assert.rejects(
    previewLegacyInventory(bytesFor(wrongHost), decoder),
    /not a known Trainyard solution URL/,
  );

  const oversized = new Uint8Array(LEGACY_INVENTORY_BYTE_LIMIT + 1);
  await assert.rejects(
    previewLegacyInventory(oversized, decoder),
    /exceeds the .*byte limit/,
  );
  assert.equal(decoderCalls, 0);
});

test("reports the exact decoder row and rejects non-canonical pieces", async () => {
  await assert.rejects(
    previewLegacyInventory(
      bytesFor(syntheticRows()),
      (_parsedMap, context) => {
        if (context.index === 0) {
          return [{ kind: "rock", x: 1, y: 1 }];
        }
        return decodeSynthetic(_parsedMap, context);
      },
      { importedAt, subtleCrypto: null },
    ),
    (error) =>
      error instanceof LegacyPackImportError &&
      error.message.includes('Decoder for row 1 "Synthetic 0"') &&
      error.message.includes("2..49"),
  );

  await assert.rejects(
    previewLegacyInventory(
      bytesFor(syntheticRows()),
      (_parsedMap, context) => {
        if (context.index === 0) throw new Error("unsupported legacy token");
        return decodeSynthetic(_parsedMap, context);
      },
      { importedAt, subtleCrypto: null },
    ),
    /Could not decode row 1 "Synthetic 0": unsupported legacy token/,
  );
});

test("memory repository installs, clones, loads, and removes a pack atomically", async () => {
  const preview = await previewLegacyInventory(
    bytesFor(syntheticRows()),
    decodeSynthetic,
    { importedAt, subtleCrypto: null },
  );
  const repository = createMemoryLegacyPackRepository();

  assert.equal(repository.storage, "memory");
  assert.equal(repository.persistent, false);
  assert.match(repository.warning, /disappear when the page reloads/);
  assert.equal(await repository.load(), null);

  const installed = await repository.install(preview);
  installed.puzzles[0].title = "Mutated caller copy";
  const loaded = await repository.load();
  assert.ok(loaded);
  assert.equal(loaded.puzzles[0].title, "Synthetic 0");
  assert.equal(await repository.remove(), true);
  assert.equal(await repository.remove(), false);
  assert.equal(await repository.load(), null);
  repository.close();
});

test("missing IndexedDB fails clearly unless temporary memory is explicit", async () => {
  await assert.rejects(
    openLegacyPackRepository({ indexedDBFactory: null }),
    (error) =>
      error instanceof LegacyPackStorageError &&
      error.message.includes("IndexedDB is unavailable") &&
      error.message.includes("not installed"),
  );

  const repository = await openLegacyPackRepository({
    indexedDBFactory: null,
    fallback: "memory",
  });
  assert.equal(repository.storage, "memory");
  assert.equal(repository.persistent, false);
});

test("blocked IndexedDB opens close a connection that succeeds late", async () => {
  let request;
  let closeCount = 0;
  const database = {
    close() {
      closeCount += 1;
    },
  };
  const factory = {
    open() {
      request = { result: database, error: null };
      queueMicrotask(() => request.onblocked());
      return request;
    },
  };

  await assert.rejects(
    openLegacyPackRepository({ indexedDBFactory: factory }),
    /upgrade is blocked by another OpenTrainyard tab/,
  );
  request.onsuccess();
  assert.equal(closeCount, 1);
});

test("IndexedDB connections close themselves when a newer schema is requested", async () => {
  let request;
  let closeCount = 0;
  const database = {
    close() {
      closeCount += 1;
    },
  };
  const factory = {
    open() {
      request = { result: database, error: null };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  };

  const repository = await openLegacyPackRepository({
    indexedDBFactory: factory,
  });
  assert.equal(typeof database.onversionchange, "function");
  database.onversionchange();
  assert.equal(closeCount, 1);
  repository.close();
  assert.equal(closeCount, 2);
});
