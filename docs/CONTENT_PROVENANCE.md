# Content provenance ledger

Starter assets documented on 2026-07-30

This ledger covers distributable game content and visual/audio assets. It is an
evidence record, not a legal opinion. The repository-level CC0 notice can apply
only to rights held by its affirmer; it does not by itself clear third-party
art, audio, puzzle layouts, names, metadata, or solutions.

## Status vocabulary and release rule

- **CLEARED**: the project records a source, creator or copyright holder, and a
  usable license or dedication.
- **UNKNOWN**: the repository does not yet contain enough evidence to make a
  distribution decision.
- **QUARANTINED**: exclude the material from clean-room builds, public packs,
  screenshots, promotional media, and automatic downloads.

`UNKNOWN / QUARANTINED` is deliberately conservative. It is not an assertion
that the material infringes anyone's rights. Only `CLEARED` material may enter
the default redistributable starter pack. A status change should add dated
evidence here rather than silently replacing the old conclusion.

## Cleared first-party content

| Paths | Content | Origin and transformation | License / dedication | Status |
| --- | --- | --- | --- | --- |
| `packs/starter/puzzles.csv`, `packs/starter/reference-tracks/*.tracks.json` | Forty-two-puzzle starter authoring catalog and fourteen canonical advanced-solution sidecars | Original clean-room layouts, reference routes, and track geometry authored for OpenTrainyard on 2026-07-29 and 2026-07-30; the six chapters introduce rocks, synchronized and queued combiners, crossings, switches, painters, repeated scissors, color queues, loops, and multi-stage yards; no source puzzle, art, or data was copied | CC0-1.0 | **CLEARED** |
| `packs/starter/puzzles/*.puzzle.json` | Forty-two named starter puzzles from “First Delivery” through “Stone Shears” | Deterministically generated from the cleared starter sources; gameplay hashes and per-record provenance are embedded | CC0-1.0 | **CLEARED** |
| `packs/starter/solutions/*.reference.solution.json` | Forty-two reference solutions, including merging, painting, splitting, queued, looping, and multi-route deliveries | Deterministically generated from the original clean-room routes or canonical track sidecars and verified by the Rust/WASM engine | CC0-1.0 | **CLEARED** |
| `packs/starter/catalog.json`, `packs/starter/collections/beginner.collection.json` | Browser catalog and ordered “Starter Yard” collection | Generated/indexed only from cleared starter records | CC0-1.0 | **CLEARED** |
| `packs/starter/manifest.json` | Starter pack metadata | Deterministically indexes the generated runtime catalog, collection, puzzles, and solutions; the repository-only authoring CSV and track sidecars are deliberately excluded | CC0-1.0 | **CLEARED** |
| `apps/web/public/icon-192.png`, `apps/web/public/icon-512.png`, `apps/web/public/apple-touch-icon.png`, `apps/web/public/favicon.png` | Web application icons | Generated deterministically by `apps/web/scripts/generate-app-icons.mjs`, a script authored in this project; no third-party source art | CC0-1.0 | **CLEARED** |
| `apps/web/public/og.png`, `apps/web/public/og-855d5c63.png` | Identical 1200×630 social previews displaying the `OpenTrainyard` title only; the fingerprinted filename is the live metadata URL and `og.png` is a stable compatibility alias | AI-generated with OpenAI ImageGen from a project-authored prompt on 2026-07-29, edited with the same tool on 2026-07-29 to remove only the subtitle/tagline, then center-fit resized to 1200×630; the edit used the preceding project-generated image and no external source art; exact generation and edit prompts and the shared SHA-256 are in `docs/IMAGE_GENERATION.md` | CC0-1.0 / public-domain dedication to the extent rights exist and can be dedicated | **CLEARED** |

The starter documents repeat their license and provenance in machine-readable
form. Their gameplay content hashes and exact payload-file hashes are recorded
in `packs/starter/manifest.json`; the manifest intentionally does not list
itself, avoiding a circular digest.

For the generated web assets, retain the generating script and prompt/generation
record with release materials. Regeneration or image editing creates a new file
revision and should be recorded here with new hashes when release tooling begins
to publish an asset manifest.

## Legacy references

The [original game](https://trainyard.ca/) is by Matt Rix. Michele Tasca’s
[earlier OpenTrainyard project](https://github.com/micoloth/OpenTrainyard)
documents the legacy implementation. The following links are references
for compatibility work. They do not grant permission to redistribute the files.

| Upstream material | Status in this edition |
| --- | --- |
| [Puzzle inventory](https://github.com/micoloth/OpenTrainyard/blob/main/assets/all_puzzles_clean_ordered.json) | Excluded. A compatible user-selected file can be read locally. |
| [Artwork](https://github.com/micoloth/OpenTrainyard/tree/main/assets/samples) and [textures](https://github.com/micoloth/OpenTrainyard/tree/main/assets/textures) | Excluded. The web app draws its own graphics. |
| [Audio](https://github.com/micoloth/OpenTrainyard/tree/main/assets/audio) | Excluded. The web app requires no audio downloads. |

The rights status of this material remains **UNKNOWN / QUARANTINED**.
The application never downloads or uploads legacy inventory files. Player
imports stay in the current browser and use the same rights status. Tests
use synthetic fixtures. Keep all personal copies outside version control.

## Evidence required for future community packs

Each submitted file or document should carry:

- stable ID, exact SHA-256, and retrieval or creation time;
- creator and submitter identities or stable handles;
- SPDX license expression or `NOASSERTION`;
- required attribution and copyright notices;
- source URL and source-local ID when imported;
- a plain-language provenance statement;
- evidence of permission when the submitter is not the creator;
- transformation history for converted, resized, traced, or generated assets.

Community uploads with missing or conflicting evidence remain quarantined. A
content hash proves byte or gameplay identity; it does not prove authorship,
license, safety, or authenticity.
