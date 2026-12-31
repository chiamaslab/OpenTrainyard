# Content pipeline and puzzle editor plan

Status: first multi-puzzle slice implemented, 2026-07-30

## Storage boundary

OpenTrainyard has three deliberately separate representations:

1. **CSV is an authoring/import format.** It is convenient for a small cleared
   catalog and for future permissioned archive imports, but it is not copied
   into the public pack, loaded by the browser, or passed to the simulator.
2. **Canonical pack JSON is the portable runtime format.** Puzzle, Solution,
   Collection, and PackManifest documents carry stable IDs, hashes, ruleset
   versions, licenses, and provenance.
3. **A browser catalog is a generated read model.** It bundles the cleared
   puzzles needed by the small web client. Player-drawn track is stored as
   canonical paired track cells, including loose draft ends and active switch
   state, then saved locally per exact puzzle revision. The simulator receives
   complete `TrackCell[]` geometry through its sparse core wire object.

The starter flow is:

```text
packs/starter/puzzles.csv
packs/starter/reference-tracks/*.tracks.json -- only for explicit solutions
        |
        v
build-starter-pack.mjs -- validation, canonicalization, hashes
        |
        +--> puzzles/*.puzzle.json
        +--> solutions/*.reference.solution.json
        +--> collections/beginner.collection.json
        +--> catalog.json
        +--> manifest.json
        |
        v
web app + manifest-driven offline cache
```

The source CSV contains only newly authored CC0 starter puzzles. The inherited
Trainyard inventory and external preservation CSVs remain quarantined until
their redistribution rights and source formats are documented.

## Starter CSV profile

`packs/starter/puzzles.csv` is the small clean-room starter profile. Each
row describes one 7x7 puzzle, its fixed endpoints, optional rocks, painters,
and splitters. Simple puzzles include one reference route per goal. Rows tagged
`merging` use two synchronized one-train routes that converge onto one shared
rail and one goal; the compiler verifies their shared suffix and resulting
mixed color. Routes may share cells when their geometry fits the classic limit
of two distinct segments in a cell; this is how generated combiners, crossings,
and switches remain explicit.
Coordinates are zero-indexed. Outlet records use
`x:y:direction:color+color`, goal records use
`x:y:accepted-side+side:color+color`, and multiple records are separated by
`|`. Obstacle records use `x:y` and are separated by `|`; an empty obstacle
field means the yard has no rocks. Painter records use
`x:y:side+side:color`; splitter records use `x:y:input-side`. Route points use
`x:y`, separated by spaces; multiple routes are also separated by `|`.
Primary-color trains entering scissors are duplicated unchanged onto both
outputs. A later starter puzzle demonstrates the advanced rule where scissors
separate a secondary-color train into its two primary components.

### Explicit reference-track sidecars

The route notation remains the shortest and most readable choice for ordinary
levels. It deliberately does not try to describe train traces, timing scripts,
or every possible machine. For a solution that uses staged merges, repeated
tiles, passive crossings, painter-then-mix chains, splitter reuse, or an
important initial switch state:

1. Set that CSV row's `reference_routes` field to exactly `@tracks`.
2. Add `packs/starter/reference-tracks/<slug>.tracks.json`.
3. Store a top-level canonical `TrackCell[]`, not a list of train journeys.

For example:

```json
[
  {
    "x": 2,
    "y": 1,
    "segments": [["left", "right"]],
    "active": 0
  },
  {
    "x": 3,
    "y": 1,
    "segments": [
      ["left", "bottom"],
      ["top", "bottom"]
    ],
    "active": 1
  }
]
```

Cells must be in row-major order (top to bottom, then left to right). Segment
endpoints use the canonical side order from the Solution schema. Each cell has
one or two distinct segments; `active` is `0` for a single segment and selects
the initially active route for a two-segment switch. Track cells cannot overlap
an outlet, goal, rock, painter, or splitter because fixed machinery already
defines its own rail. Every segment endpoint must stay on the board and be
reciprocated by an adjacent track or a compatible fixed-piece port. Outlets use
their departure side, goals use their accepted sides, painters use their fixed
segment, and splitters use their input plus the two perpendicular outputs. A
rock and the side opposite a splitter input have no rail port.

The compiler loads only sidecars named by `@tracks` rows, caps each one at
64 KiB, validates its exact object shape, coordinates, ordering, segments,
duplicates, fixed-piece overlaps, active index, board endpoints, reciprocal
connections, and fixed-piece ports, then embeds those cells in the same
canonical Solution format used by route-authored levels. An explicit solution
omits the optional `metrics.ticks` field because its completion time is
established by simulation rather than inferred from route lengths.

`@tracks` replaces the old need to add another special CSV route tag for each
new mechanic. Puzzle metadata and fixed pieces stay compact in CSV while the
solution is expressed directly in the engine's stable geometry vocabulary.

The importer:

- accepts RFC 4180 quoted commas, quotes, CRLF, and embedded newlines;
- caps input at 1 MiB;
- requires the exact profile header;
- rejects duplicate IDs, bad coordinates, route jumps, repeated cells within
  one route, more than two segments in a shared route cell, fixed-piece
  collisions, routes through rocks, painters used outside their fixed segment,
  scissors entered from the wrong side or missing an output, unsynchronized
  combiner routes, incorrect merged colors, mismatched aggregate outlet/goal
  colors for non-transforming puzzles, and endpoint directions that disagree
  with a route;
- generates canonical segment order;
- calculates gameplay hashes using canonical JSON and exact file-byte hashes
  using SHA-256;
- writes collection and manifest references only after the whole input
  validates.

Development and production builds run the engine-backed content check
automatically after preparing generated assets. It can also be run directly
from `apps/web` while authoring:

```sh
npm run content:check
```

The content check compiles the CSV and any referenced sidecars in memory, checks
collection order and exact puzzle/solution references, and runs every reference
solution through the WASM core shipped with the web app. It prints each level's
order, solve status, ticks, track cells, segments, and double-track count, then
fails the command if any solution does not solve. It does not write or publish a
pack.

This profile is intentionally narrow. Other importers are separate, named
profiles based on an exact known shape; they do not guess that an unknown file
follows the starter layout.

## Local legacy compatibility profile

The web app can preview and install the repository-era 231-row legacy inventory
JSON when the user selects or drops a file or pastes its contents. OpenTrainyard does not
bundle, fetch, proxy, or provide that inventory. The browser importer:

- accepts only a root JSON array matching the exact known 231-row profile and
  Regular/Express/Bonus counts of 98/68/65;
- caps the file at 2 MiB and 500 rows, bounds retained strings, and validates
  known Trainyard solution-page URLs without opening them;
- decodes each 7x7 `parsed_map` through the same Rust/WASM legacy codec used by
  native tests;
- computes the source SHA-256, canonical puzzle hashes, and deterministic IDs
  locally, with a fallback when SubtleCrypto is unavailable;
- previews the file name, size, digest, counts, ignored fields, and unresolved
  rights state before an explicit **Install on this browser** action;
- retains only bounded metadata and canonical game state in IndexedDB; remote
  thumbnails and blueprint URLs are ignored and never fetched;
- marks every installed record `unknown`, `NOASSERTION`, quarantined, and
  local-only.

The three installed collections preserve source-relative order. Campaign tabs
scope the title-screen list and Previous/Next navigation to Starter, Regular,
Express, or Bonus. IndexedDB stores each installation separately for each origin. The user must
choose the file separately in each browser where they want it.

This local compatibility boundary does not establish redistribution rights and
does not make the inventory eligible for a public pack. The larger preservation
CSV uses a different compact `puzzleString` format and remains unsupported until
that codec and its rights policy are separately implemented.

## Runtime repository and local track storage

The web client performs narrow starter-profile structural validation while
reading the generated `catalog.json`, then adds any locally installed legacy
campaigns from IndexedDB. All geometry, fixed-side rules, track import/export,
and WASM calls receive the selected Puzzle rather than referring to a
hard-coded level.

The generated catalog preserves collection order and supplies the title-screen
level list plus Home, Previous, and Next behavior. Navigation does not wrap:

- first puzzle: Previous disabled;
- middle puzzle: both enabled;
- final puzzle: Next disabled.

Player drafts are stored separately for every immutable puzzle revision:

```text
opentrainyard:draft:v1:<puzzle-id>:<puzzle-content-hash>
```

Tool and speed preferences are global. The last selected campaign and puzzle
are stored in `opentrainyard:active-content:v2`; the old starter-only selection
key migrates on read. A changed puzzle hash therefore opens with a clean draft
rather than silently applying track from an older layout.

Legacy `{edges}` drafts are migrated on read. New saves retain segment pairing,
one-sided draft ends, and the active index for a switch. Drawing a second route
through an occupied cell creates a passive perpendicular crossing or a switch;
segment-aware drag erase can remove one route without destroying the other.

Imported campaign documents live in IndexedDB while small player drafts remain
in localStorage under their puzzle ID and hash. Full canonical Solution
import/export, including metadata, license, and provenance, is a required next
step before player tracks are treated as portable interchange.

## Puzzle editor architecture

The existing Draw/Erase controls are a **solution editor**. The future puzzle
editor should be a separate route and state machine so fixed-piece authoring
does not complicate normal play.

### Draft and publication model

- `PuzzleDraft` is mutable, device-local, and identified by a draft UUID.
- The draft UUID is never reused as a published stable puzzle ID. A trusted
  publisher assigns or approves the stable ID/slug at publication time.
- A published `Puzzle` is immutable and identified by stable ID plus content
  hash.
- Editing a published puzzle creates a new revision. It never overwrites a
  previously published hash.
- Test play creates a temporary `DraftSolution`; it does not publish either
  document.

### Reusable parts

Extract the board and fixed-piece renderer from the game screen, then compose
them in `/editor` with:

- a metadata form for title, description, difficulty, tags, creator
  attribution, license choice, and supporting rights/provenance evidence;
- a piece palette: outlet, goal, rock, painter, splitter, select, erase;
- a property inspector for direction, train queues, accepted sides, colors,
  and painter/splitter settings;
- a command reducer. Undo/redo belongs here even though it is unnecessary in
  the fast solution drawer;
- structural validation for bounds, overlaps, missing outlet/goal, empty
  queues, and unsupported combinations;
- live test play through the same WASM engine;
- IndexedDB autosave with an explicit schema/migration version;
- JSON and CSV import into a review state;
- export that calculates hashes and attaches author, license, attribution, and
  provenance.

The play board now uses canonical paired track-cell state with up to two
segments and an active switch index. That prerequisite can be extracted into
the shared editor subsystem without baking a one-route-per-cell limit into
editor test play.

The editor exports a standalone `PuzzleDraft` or candidate immutable revision.
A separate trusted pack builder/curator validates that candidate, applies the
publishing policy, and updates Collection and PackManifest references
atomically. The editor never mutates an installed pack in place and never
self-promotes imported metadata to `cleared`. Publishing a new hash preserves
the meaning of existing references to the stable ID plus an older hash.

### Import and trust states

Every import receives one of these review outcomes:

- `cleared`: evidence and license satisfy the selected publishing policy and a
  draft may be instantiated;
- `quarantined`: structurally readable and may be reviewed as a draft, but is
  not eligible for a default pack;
- `rejected`: malformed, unsafe, or inconsistent, so no draft is created.

Source URLs are evidence only. The editor/importer must never fetch arbitrary
URLs, execute pack code, or treat an archive-preservation grant as a
redistribution license.

## Editor acceptance criteria

Before the editor is considered usable:

- all five fixed-piece kinds can be added, moved, configured, and removed;
- title, classification, creator, license, attribution, and evidence fields are
  collected and validated before a publication candidate is created;
- out-of-bounds pieces, overlaps, and missing outlet/goal are rejected;
- drafts survive reload and schema migration;
- test play never mutates the published puzzle or editor draft;
- export validates against the canonical schema and reimports with the same
  gameplay projection/hash;
- changing a published layout creates a new immutable revision;
- imported CSV/JSON displays license/provenance status before it can enter a
  distributable pack;
- keyboard, touch, focus order, reduced motion, and non-color-only markers are
  covered.

## Next content-system steps

1. Generalize the local campaign adapter into a `PackRepository` that resolves
   manifest → collection → exact puzzle references.
2. Add signed publisher identity plus semantic hash/reference verification for
   non-local packs.
3. Move large local drafts from localStorage to an IndexedDB adapter without changing
   the session API.
4. Extract board/piece rendering and the session reducer before starting
   `/editor`.
5. Add the separately specified compact `puzzleString` codec before considering
   a streaming preservation-CSV importer; keep all resulting content local and
   quarantined until rights are cleared.
6. Replace the lightweight player-track JSON with the complete canonical
   Solution envelope; exact puzzle ID, hash, and ruleset matching is already
   enforced by the current lightweight importer.
