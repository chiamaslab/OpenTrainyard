# OpenTrainyard

**[Play OpenTrainyard in your browser](https://chiamaslab.github.io/opentrainyard-play/)**

Build railways, mix colors and deliver every train. The 42 original puzzles
start with a single turn and progress to synchronized arrivals, crossings,
switches, painters and splitters. Your drafts and progress stay in your
browser. Once the home screen says “Offline ready”, you can play without a
connection.

## Run locally

With Node.js 22.13.0 or newer and npm, run these commands from the repository root.

```sh
cd apps/web
npm ci
npm run dev
```

A prebuilt WebAssembly engine is included. You only need Rust to work on
the simulation or rebuild the engine. The [development guide](docs/DEVELOPMENT.md)
covers tests and reproducible builds.

## Explore the project

| Directory | Contents |
| --- | --- |
| [apps/web](apps/web) | React game, installable web app, static build and browser tests |
| [crates/trainyard-core](crates/trainyard-core) | Deterministic Rust simulation, WebAssembly exports and compatibility parser |
| [packs/starter](packs/starter) | Puzzle catalog, reference solutions and source CSV |
| [packages/formats](packages/formats) | JSON schemas for puzzles, solutions, collections and manifests |

To contribute a puzzle, see the [authoring guide](docs/CONTENT_PIPELINE_AND_EDITOR.md)
and [content provenance](docs/CONTENT_PROVENANCE.md). Pushes to `main`
automatically test the engine and web app, check all reference solutions and
publish changed builds to [GitHub Pages](apps/web/README.md#github-pages).

## Credits and legacy material

Matt Rix created [Trainyard](https://trainyard.ca/). This independent browser
edition continues the open-source work of
[Michele Tasca](https://github.com/micoloth/OpenTrainyard). It has no
affiliation with or endorsement from the original game's creators.

The earlier project maintains its own [puzzle inventory, artwork and
audio](https://github.com/micoloth/OpenTrainyard/tree/main/assets). This
repository ships only the original starter pack and web artwork. If you
already have a compatible inventory that you are entitled to use, choose
**Use a local legacy inventory** in the game. The browser reads the file
locally. It does not upload it or fetch images or other legacy assets.

The [CC0 1.0 dedication](LICENSE) covers project contributions to the
extent their authors hold the rights. Third-party material retains its own
terms. See [credits and license notices](apps/web/public/NOTICE.txt).
