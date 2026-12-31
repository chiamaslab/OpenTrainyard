# trainyard-core

`trainyard-core` is a small, renderer-independent implementation of the
classic Trainyard rules. It has no Bevy dependency and makes no platform,
clock, or random-number calls. The same puzzle, solution, and tick limit
therefore always produce the same result.

The crate is currently standalone rather than a member of the legacy root
package:

```sh
cargo test --manifest-path crates/trainyard-core/Cargo.toml
```

## Canonical JSON

Coordinates are zero-indexed from the top-left. The first release accepts only
a 7x7 board and the `classic@1` ruleset.

```json
{
  "schemaVersion": 1,
  "id": "starter:first-delivery",
  "ruleset": "classic@1",
  "width": 7,
  "height": 7,
  "pieces": [
    {
      "kind": "outlet",
      "x": 1,
      "y": 5,
      "direction": "right",
      "queue": ["red"]
    },
    {
      "kind": "goal",
      "x": 5,
      "y": 1,
      "acceptedSides": ["left"],
      "required": ["red"]
    }
  ]
}
```

Puzzle `pieces` are sparse. Missing cells are empty. Supported kinds are
`rock`, `outlet`, `goal`, `painter`, and `splitter`. Colors are `red`, `blue`,
`yellow`, `orange`, `green`, `purple`, and `brown`; sides are `top`, `bottom`,
`left`, and `right`. A splitter declares the side a train enters through with
`inputSide`.

A track segment is a pair of connected sides. Wire JSON uses the canonical
endpoint order `left < top < bottom < right`; `TrackSegment::new` normalizes
programmatic inputs to that order, while JSON imports reject reversed or
degenerate pairs. A track cell contains one or two segments:

```json
{
  "schemaVersion": 1,
  "puzzleId": "starter:first-delivery",
  "tracks": [
    {
      "x": 2,
      "y": 5,
      "segments": [["left", "top"]],
      "active": 0
    },
    {
      "x": 2,
      "y": 4,
      "segments": [["top", "bottom"]],
      "active": 0
    }
  ]
}
```

For a switch, `active` selects the initially preferred segment. A train uses
that segment when it connects to the entry side, otherwise it uses the other
connected segment. Only double tracks whose routes share one side are switches,
and they toggle after each train leaves. Passive double tracks—a perpendicular
straight crossing or either disjoint-corner pairing—do not toggle.

`Solution::metrics()` reports:

- `trackCount`: the number of occupied track cells.
- `doubleTrackCount`: the number of those cells with two segments.

## Rust and WebAssembly APIs

Native callers use:

```rust
let result = trainyard_core::run_solution(&puzzle, &solution, 512);
```

With the default `wasm` feature, the crate also exports:

```text
run_solution_json(puzzle_json, solution_json, max_ticks) -> String
```

The returned string always contains JSON, including for malformed input:

```json
{
  "status": "solved",
  "ticks": 9,
  "trackCount": 7,
  "doubleTrackCount": 0,
  "events": []
}
```

Statuses are `solved`, `crashed`, `incomplete`, `loop`, and `invalid`.
Diagnostic events cover emission, delivery, paint, split, switch, mixing, and
crash transitions. Build for a browser with your preferred wasm-bindgen
frontend, for example:

```sh
cargo build \
  --manifest-path crates/trainyard-core/Cargo.toml \
  --target wasm32-unknown-unknown \
  --release
```

## Legacy text import

`parse_legacy_grid` and `parse_legacy_grid_with_id` read the compact format
used by the [upstream project](https://github.com/micoloth/OpenTrainyard).

- `00`: empty
- `MM`: rock
- `St_r`, `Sr_by`, etc.: outlet direction and color queue
- `E0010_r`: goal side mask (top, bottom, left, right) and required colors
- `01` through `06`: single track
- two digits from `1` through `6`: double track, first segment initially active
- `r1`, `b5`, etc.: painter color and built-in segment
- `D1` through `D4`: splitter input side

Historical board strings are x-major: the line number is `x` and the token
number is `y`. The importer deliberately applies the transpose used by the old
Bevy simulator. It returns a `LegacyGrid` containing fixed pieces as a
`Puzzle` and any embedded tracks as a separate `Solution`.

Legacy color letters are `r`, `b`, `y`, `o`, `g`, `p`, and `z` (brown).
Track digits are:

| Digit | Connected sides |
| --- | --- |
| 1 | top-left |
| 2 | top-bottom |
| 3 | top-right |
| 4 | left-bottom |
| 5 | left-right |
| 6 | bottom-right |

## Implemented rules and current limits

The first vertical slice implements outlet queues, goal requirements, track
movement, alternating switches, double tracks, crossing and border color
mixing, merging, painters, and color splitters. A repeated complete state is
reported as a loop.

The engine intentionally does not contain rendering, animation timing, input
gestures, persistence, puzzle discovery, scores, or copyrighted game assets.
Logical ticks are discrete and may not equal the presentation-time counter of
the legacy Bevy UI. Exotic simultaneous collisions involving more than two
trains deterministically become brown; those edge cases still need comparison
against recordings of the original game.
