# Development

A fresh clone includes the 42 original starter puzzles and the prebuilt
browser engine. Local play and tests need no hosting account, server
credentials or legacy assets.

## Prerequisites

- Node.js 22.13.0 or newer, including npm.
- [rustup](https://rustup.rs/) for Rust development.
- A shell that supports the commands below.

The root `rust-toolchain.toml` selects stable Rust with the minimal profile and
the `wasm32-unknown-unknown` target. Running Rust commands from this checkout
lets rustup install and select that configuration.

## Fresh setup

From the repository root:

```sh
cd apps/web
npm ci
npm run assets:prepare
cd ../..
```

`assets:prepare` copies the cleared starter pack from `packs/starter` to the
web app's generated public tree and regenerates the first-party application
icons. It also runs automatically before `npm run dev` and `npm run build`.
Edit the source pack or icon generator, not their generated copies.

## Native core

Check the standalone rules engine from the repository root.

```sh
cargo fmt --manifest-path crates/trainyard-core/Cargo.toml -- --check
cargo test --manifest-path crates/trainyard-core/Cargo.toml --no-default-features
```

## WebAssembly binding

The `wasm-bindgen` CLI must match the Rust crate version in
`crates/trainyard-core/Cargo.lock`. The current lock resolves version 0.2.126:

```sh
cargo install wasm-bindgen-cli --version 0.2.126 --locked
export RUSTFLAGS="--remap-path-prefix=$HOME=/build --remap-path-prefix=$PWD=/src"
cargo build --locked --manifest-path crates/trainyard-core/Cargo.toml \
  --target wasm32-unknown-unknown \
  --release
wasm-bindgen \
  crates/trainyard-core/target/wasm32-unknown-unknown/release/trainyard_core.wasm \
  --out-dir apps/web/public/wasm \
  --out-name trainyard_core \
  --target web
```

This writes `trainyard_core.js` and `trainyard_core_bg.wasm` into
`apps/web/public/wasm`. Regenerate both after changing the Rust API. The web
adapter falls back to its TypeScript implementation when those files are not
present, so native engine work does not require a WASM build on every edit.

## Web app

```sh
cd apps/web
npm run dev
```

Before handing off a change, run:

```sh
cd apps/web
npm run lint
npm run typecheck
npm test
```

`npm test` invokes the production build, which also refreshes generated
content and icons, and then runs the Node test suite. Use `npm ci`, rather than
`npm install`, when reproducing CI from a clean checkout.

### Static build and offline testing

Run `npm run build:pages` in `apps/web` to generate `out/`. The build
checks the pack manifest and runs the reference solutions against the
packaged engine. For an installable app preview, use `npm run preview:pwa`
and open the localhost URL. After the game reports “Offline ready”, disable
the network in your browser and reload.

## Content and provenance boundary

Only files marked **CLEARED** in `docs/CONTENT_PROVENANCE.md` may enter
`packs/starter`, `apps/web/public`, screenshots, or release archives. The [upstream legacy assets](https://github.com/micoloth/OpenTrainyard/tree/main/assets)
are outside this tree.

For new puzzles, art, audio, or community packs:

1. create or obtain the material without copying quarantined sources;
2. record creator, source, license, transformation history, and SHA-256;
3. add the evidence to `docs/CONTENT_PROVENANCE.md`;
4. validate structured content against `packages/formats/schemas`;
5. run `npm run assets:prepare` from `apps/web`.

Treat original Trainyard content and branding as compatibility material until
written permission or another documented license clears the exact files and
uses involved.
