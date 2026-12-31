# OpenTrainyard content formats

Status: experimental version 1

This package defines the portable boundary between the game engine and content
packs. The schemas use JSON Schema 2020-12 and deliberately keep the runtime
wire format small:

| Document | Schema | Purpose |
| --- | --- | --- |
| `Puzzle` | `schemas/puzzle.schema.json` | Fixed board pieces, with no player track |
| `Solution` | `schemas/solution.schema.json` | Sparse player track for one exact puzzle revision |
| `Collection` | `schemas/collection.schema.json` | Ordered puzzle references; “regular”, “bonus”, and similar labels belong here |
| `PackManifest` | `schemas/pack-manifest.schema.json` | Versioned file index, integrity metadata, licenses, and provenance |

`schemas/common.schema.json` is the local definition library used by all four
document schemas.

## Version, IDs, and coordinates

- `schemaVersion` is the integer `1` for each version-1 document.
- `ruleset` is `classic@1`. Document format versions and simulation rules
  versions are intentionally separate.
- Stable IDs are lowercase namespaced strings such as
  `starter:first-delivery`. An ID is a durable name; `contentHash` identifies a
  particular gameplay revision of that name.
- Board coordinates are zero-indexed. `x` increases from left to right and `y`
  increases from top to bottom.
- An outlet's `direction` is the side through which trains leave. A goal's
  `acceptedSides` are the sides through which trains may enter.
- A track segment is an undirected connection, encoded in one of these
  canonical endpoint orders: `left-top`, `top-bottom`, `top-right`,
  `left-bottom`, `left-right`, or `bottom-right`. `active` is the zero-based
  active segment index for a switch. Reversing a pair is not canonical.

The JSON schemas validate structure. A loader must additionally reject
duplicate fixed-piece coordinates, duplicate track-cell coordinates, an
`active` index outside its `segments` array, track on a fixed piece, broken
references, hash mismatches, and any ruleset-specific inconsistency.

## Hash contract

Every digest is lowercase `sha256:` followed by 64 hexadecimal characters.
Content hashes use SHA-256 over the UTF-8 bytes of an RFC 8785 JSON
Canonicalization Scheme (JCS) serialization. Arrays retain their stored order.
Version 1 uses these projections:

```text
Puzzle       { ruleset, width, height, pieces }
Solution     { ruleset, puzzleId, puzzleHash, tracks }
Collection   { ruleset, entries }
PackManifest { id, version, compatibleRulesets, files }
```

Display text, IDs (except the manifest ID and solution references), metrics,
licenses, provenance, and `legacyRaw` records are not gameplay identity. This
allows corrections to descriptions or evidence without silently creating a
new puzzle revision. A changed gameplay projection must produce a new
`contentHash`; references to the old hash continue to mean the old revision.

Each manifest `files[].sha256` is instead a SHA-256 of the exact file bytes,
including whitespace and the final newline, and `byteLength` is the exact byte
length. It protects the full document, including its license and provenance.

The manifest intentionally does not list or byte-hash itself. Listing itself
would create a circular digest. Its `contentHash` covers the canonical manifest
projection above, while every runtime payload file has an exact byte hash.
There are no hash placeholders in the starter pack. A registry, signed release,
or other trusted transport may publish a digest or signature for the manifest
itself; hashes provide integrity, not publisher authenticity.

## Validation

Any Draft 2020-12 validator that supports local reference registration can use
these schemas. For example, with `ajv-cli` available:

```sh
cd packages/formats
ajv validate --spec=draft2020 -r schemas/common.schema.json \
  -s schemas/puzzle.schema.json \
  -d '../../packs/starter/puzzles/*.json'
ajv validate --spec=draft2020 -r schemas/common.schema.json \
  -s schemas/solution.schema.json \
  -d '../../packs/starter/solutions/*.json'
ajv validate --spec=draft2020 -r schemas/common.schema.json \
  -s schemas/collection.schema.json \
  -d '../../packs/starter/collections/*.json'
ajv validate --spec=draft2020 -r schemas/common.schema.json \
  -s schemas/pack-manifest.schema.json \
  -d ../../packs/starter/manifest.json
```

Validation at an import boundary should proceed in this order:

1. Enforce compressed and uncompressed size, file-count, path-depth, and
   document-size limits. Reject absolute paths, `..`, links, duplicate paths,
   and case-colliding paths.
2. Verify each listed file's exact byte length and SHA-256 before accepting it.
3. Parse JSON with duplicate-object-key rejection.
4. Apply the matching JSON schema and the semantic checks listed above.
5. Recompute all content hashes and resolve every ID-plus-hash reference.
6. Apply the license/provenance policy. `unknown` and `restricted` material is
   quarantined and is not eligible for a redistributable pack.

Source URLs are evidence strings, not download instructions. Importing a pack
must never fetch a URL, evaluate a string, or load executable code from the
pack.

## Legacy raw data

`Puzzle`, `Solution`, and `Collection` may carry a `legacyRaw` array. Each entry
holds an exact decoded source string, its format label, and the SHA-256 of the
UTF-8 bytes of that string. Imported records should also include the source URL,
source-local ID, retrieval time, and corresponding `provenance.sources`
evidence.

Legacy strings are archival evidence for isolated, round-trippable codecs.
They are never canonical board state, never executable input, and never a
substitute for schema and semantic validation. Decoders must produce a fresh
canonical document and must not leak source-specific fields into the simulator.
Because `legacyRaw` is excluded from gameplay content hashes, attaching or
correcting source evidence does not change an otherwise identical layout.

Preserving raw data does not grant redistribution rights. An imported document
remains quarantined until its license and provenance are independently cleared.

## Licenses and the starter pack

Each document carries its own machine-readable license record because a
repository-level license cannot clear third-party material. `NOASSERTION` is
used when evidence is missing; it must not be interpreted as permission.

The CSV, track sidecars, and generated JSON files in `packs/starter` are newly
authored clean-room content and are dedicated under `CC0-1.0`. The forty-two
starter layouts and solutions are original OpenTrainyard work, and the pack
contains no original Trainyard art, audio, puzzle data, solution data, names,
or branding. Empty attribution arrays mean that CC0 does not require
attribution; provenance statements are still retained as factual history.

CC0 applies only to rights held by each contributor and does not grant
trademark, patent, privacy, or third-party rights.
