# OpenTrainyard web

This directory contains the mobile-first OpenTrainyard PWA. The current slice
ships forty-two clean-room starter puzzles across Trackwork, Dispatch,
Confluence, Colour Works, Paint Shops, and Scissor Yard chapters. It includes a
title-screen level library, Home/Previous/Next navigation, synchronized
combiners and color queues, passive crossings, alternating switches, painters,
color-decomposing scissors, rock obstacles, queued and multi-color trains,
per-puzzle track drafts, an optional browser-local legacy inventory installer, fast
mouse/touch/keyboard drawing and segment-aware erasing, adjustable replay
speed, deterministic simulation, JSON import/export, and offline installation.

## Run locally

Node.js 22.13.0 or newer is required.

```sh
npm ci
npm run dev
```

`predev` and `prebuild` compile the cleared starter CSV and any explicitly
referenced canonical track sidecars into pack JSON, copy the manifest allowlist
into the public tree, generate the app's internal catalog module, and regenerate
the first-party PNG icons.

### GitHub Pages

[Play OpenTrainyard](https://chiamaslab.github.io/opentrainyard-play/).
GitHub Pages serves the root of `main` in the separate public
[opentrainyard-play repository](https://github.com/chiamaslab/opentrainyard-play).
Every push to `main` in the source repository runs
[CI](../../.github/workflows/ci.yml). It rebuilds the WASM engine from Rust,
tests the engine and web app, and creates the static site. After both jobs
pass, a separate runner publishes changed output if the commit is still the
tip of `main`. Pull requests and other branches cannot trigger the publish job.

Run `npm run build:pages` from this directory after `npm ci`. The standalone
Vite entry in `github-pages/` uses the same React game as the server build.
It writes `out/`, verifies starter file hashes and license status, checks
that the engine omits local build paths, and runs the reference solutions
with that copy. Keep the release notices in `public/NOTICE.txt` current.

To retry, run CI on `main` from the Actions tab. Check the Pages deployment in
the public repository after CI pushes a change. The live title screen should
report “WASM core” and “Offline ready”. Each changed build updates the offline
cache without clearing saved progress.

Only the publish step uses the `PAGES_DEPLOY_KEY` Actions secret. Its public
key has write access to the site repository only. To rotate it, replace that
deploy key and the matching source secret. The source repository allows the
four pinned GitHub Actions in CI. Update the allowlist when changing their
versions.

### Optional local legacy inventory

The [import panel](https://chiamaslab.github.io/opentrainyard-play/#import)
accepts a local file, drag and drop, or pasted JSON. All three paths use
the same size limit and 231-row validation. Players can review the counts
and install the Regular, Express, and Bonus campaigns in that
browser’s IndexedDB. The app does not include, download, proxy, or upload that
file, and it never fetches remote images referenced by it. Imported records are
labelled local-only with unresolved rights (`NOASSERTION`). Installing on
localhost does not install the pack for other sites. The
[legacy references](../../docs/CONTENT_PROVENANCE.md#legacy-references)
document which files are external.

## Validate

```sh
npm run lint
npm run typecheck
npm test
```

`npm test` performs a production build and then runs the server-render,
manifest, content, and WASM contract tests.

The generated browser binding lives in `public/wasm`. Rebuild it from the
repository root after changing `crates/trainyard-core`; the exact command is
documented in `../../docs/DEVELOPMENT.md`.

## Content boundary

Only material marked **CLEARED** in `../../docs/CONTENT_PROVENANCE.md` may be
copied into this app or its release artifacts. See the [upstream project](https://github.com/micoloth/OpenTrainyard)
for the earlier implementation. The web game has no runtime dependency on
its puzzles, artwork or audio.
