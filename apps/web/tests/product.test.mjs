import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, readFile, stat } from "node:fs/promises";
import test from "node:test";

import { journeysFromWasmEvents } from "../app/engine.ts";

const publicRoot = new URL("../public/", import.meta.url);
const builtClientRoot = new URL("../dist/client/", import.meta.url);
const packRoot = new URL("packs/starter/", builtClientRoot);

let wasmPromise;

async function fetchApp(pathname, accept) {
  const { default: handleRequest } = await import(
    new URL(`../dist/server/index.js?test=${process.pid}`, import.meta.url).href
  );
  return handleRequest(
    new Request(new URL(pathname, "http://localhost"), { headers: { accept } }),
  );
}

async function readJson(url) {
  return JSON.parse(await readFile(url, "utf8"));
}

async function sha256(url) {
  return createHash("sha256").update(await readFile(url)).digest("hex");
}

async function loadWasmCore() {
  wasmPromise ??= (async () => {
    const wasmBindings = await import(
      new URL(
        `../dist/client/wasm/trainyard_core.js?test=${process.pid}`,
        import.meta.url,
      ).href
    );
    const bytes = await readFile(
      new URL("../dist/client/wasm/trainyard_core_bg.wasm", import.meta.url),
    );
    await wasmBindings.default({ module_or_path: bytes });
    return wasmBindings;
  })();
  return wasmPromise;
}

test("server-renders the OpenTrainyard title screen and puzzle library", async () => {
  const response = await fetchApp("/", "text/html");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  const renderedHtml = html.replaceAll("<!-- -->", "");
  assert.match(html, /<title>OpenTrainyard<\/title>/i);
  assert.match(html, />OpenTrainyard</);
  assert.match(html, /<h1 id="home-title">OpenTrainyard<\/h1>/);
  assert.doesNotMatch(html, /<h1[^>]*(?:autofocus|tabindex=)/i);
  assert.match(html, />First Delivery</);
  assert.match(html, /An open-source railway-routing puzzle for the web\./);
  assert.match(html, /Continue current yard/);
  assert.match(html, />Choose a puzzle</);
  assert.match(html, /id="level-list"/);
  assert.match(renderedHtml, /42 yards/);
  assert.match(html, />Main Line</);
  assert.match(html, />Crossing Paths</);
  assert.match(html, />Alternating Junction</);
  assert.match(html, />Cobalt Paint Turn</);
  assert.match(html, />Tangerine Fork</);
  assert.match(html, />Scissor School</);
  assert.match(html, />Red Reunion</);
  assert.match(html, />Red Delay</);
  assert.match(html, />Green Junction</);
  assert.match(html, />Orange Descent</);
  assert.match(html, />Purple Confluence</);
  assert.match(html, />Westbound Return</);
  assert.match(html, />Cross Town</);
  assert.match(html, />Signal Steps</);
  assert.doesNotMatch(html, />Orange Assembly</);
  assert.match(html, />Green Timing</);
  assert.match(html, />Primary Schedule</);
  assert.match(html, />Double Dispatch</);
  assert.match(html, />Cobalt Cutaround</);
  assert.match(html, />Saffron Passage</);
  assert.doesNotMatch(html, />Cobalt Canary Cadence</);
  assert.doesNotMatch(html, />Twin Deck Detours</);
  assert.match(html, />Tricolor Slalom</);
  assert.match(html, />Rockline Manifest</);
  assert.match(html, />Two-Tone Turnout</);
  assert.match(html, />Triple Reunion</);
  assert.match(html, />Blue Wash</);
  assert.match(html, />Stone Shears</);
  assert.match(html, /rock obstacles/);
  assert.match(html, /aria-label="Offline play and progress"/);
  assert.match(html, /og-855d5c63\.png/);

  assert.doesNotMatch(html, /class="site-header"/);
  assert.doesNotMatch(html, /id="puzzle-board"/);
  assert.doesNotMatch(html, /Run yard/);
  assert.doesNotMatch(html, /Draw the line\. Run the yard\./);
  assert.doesNotMatch(html, />\s*Undo\s*</i);
  assert.doesNotMatch(html, />\s*Redo\s*</i);
  assert.doesNotMatch(html, />\s*Clear\s*</i);
  assert.doesNotMatch(
    html,
    /Mouse shortcut:\s*right-drag to erase/i,
  );
  assert.doesNotMatch(html, /codex-preview/i);
  assert.doesNotMatch(html, /Your site is taking shape/i);
  assert.doesNotMatch(html, /react-loading-skeleton/i);
  assert.match(html, />Progress tools</);
  assert.match(html, />Clear all progress</);
});

test("puzzle controls start on Draw and use one rerunnable Run action", async () => {
  const source = await readFile(
    new URL("../app/TrainyardGame.tsx", import.meta.url),
    "utf8",
  );
  const functionSource = (name) => {
    const start = source.indexOf(`const ${name} =`);
    assert.notEqual(start, -1, `${name} is missing`);
    const end = source.indexOf("\n  };", start);
    assert.notEqual(end, -1, `${name} does not have a bounded body`);
    return source.slice(start, end);
  };

  assert.match(source, /const \[tool, setTool\] = useState<Tool>\("draw"\)/);
  assert.match(functionSource("openPuzzle"), /setTool\("draw"\)/);
  assert.match(functionSource("openPuzzle"), /selectPuzzle\(nextIndex\)/);
  assert.match(functionSource("openPuzzle"), /setScreen\("game"\)/);
  assert.match(functionSource("selectPuzzle"), /setTool\("draw"\)/);
  assert.match(functionSource("selectCampaign"), /setTool\("draw"\)/);
  assert.doesNotMatch(source, /saved\.tool/);
  assert.match(source, /JSON\.stringify\(\{ speed \}\)/);
  assert.match(
    source,
    /\{runState === "paused" \? "Resume" : "Run"\}/,
  );
  assert.doesNotMatch(source, />\s*Reset\s*</);
  assert.doesNotMatch(source, /className="reset-button"/);
  assert.match(source, /const \[undoStack, setUndoStack\] = useState/);
  assert.match(source, /aria-label="Undo last track edit"/);
  assert.match(source, /disabled=\{undoStack\.length === 0\}/);
  assert.match(source, /Last track edit undone\./);
  assert.match(source, /screen !== "game" \|\| undoStack\.length === 0/);
  assert.match(functionSource("selectPuzzle"), /setUndoStack\(\[\]\)/);
  assert.match(functionSource("selectCampaign"), /setUndoStack\(\[\]\)/);
  assert.match(functionSource("clearAllProgress"), /setUndoStack\(\[\]\)/);
});

test("Next unlocks on exact-revision completion with a local development bypass", async () => {
  const [source, progressSource, css] = await Promise.all([
    readFile(new URL("../app/TrainyardGame.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/progress.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);

  assert.match(source, /loadCompletedPuzzleKeys\(localStorage\)/);
  assert.match(source, /markPuzzleComplete\(puzzle\)/);
  assert.match(source, /puzzleCompletionKey\(\s*puzzle\.id,\s*puzzle\.contentHash/);
  assert.match(source, /aria-disabled=\{hasNextPuzzle && !currentPuzzleSolved\}/);
  assert.match(source, /next-puzzle-button/);
  assert.match(source, /isRapidSecondTap/);
  assert.match(source, /DEV_NEXT_HOLD_MS/);
  assert.match(source, /setCompletedPuzzleKeys\(new Set\(\)\)/);
  assert.match(progressSource, /opentrainyard:solved:v1:/);
  assert.match(
    progressSource,
    /key\.startsWith\(COMPLETED_PUZZLE_PREFIX\)/,
  );
  assert.match(
    css,
    /\.next-puzzle-button\.unlocked\s*\{[^}]*background:\s*var\(--green\)/s,
  );
});

test("pointer drawing keeps valid work and records one undo snapshot per gesture", async () => {
  const source = await readFile(
    new URL("../app/TrainyardGame.tsx", import.meta.url),
    "utf8",
  );
  const finishStart = source.indexOf("const finishGesture =");
  const finishEnd = source.indexOf("\n  };", finishStart);
  const finishSource = source.slice(finishStart, finishEnd);

  assert.match(finishSource, /setTracks\(result\.tracks\)/);
  assert.match(finishSource, /normalizeDraftTracks\(puzzle, gesture\.base\)/);
  assert.match(
    finishSource,
    /The valid part of the track was kept\./,
  );
  assert.doesNotMatch(
    finishSource,
    /if \(result\.error\)[\s\S]*setTracks\(gesture\.base\)/,
  );
});

test("passive double tracks rotate only on a rapid second mouse or touch tap", async () => {
  const source = await readFile(
    new URL("../app/TrainyardGame.tsx", import.meta.url),
    "utf8",
  );
  const finishStart = source.indexOf("const finishGesture =");
  const finishEnd = source.indexOf("\n  };", finishStart);
  const finishSource = source.slice(finishStart, finishEnd);

  assert.match(
    finishSource,
    /track && isDraftPassiveDoubleTrack\(track\)/,
  );
  assert.match(finishSource, /previous\.action !== "rotate"/);
  assert.match(
    finishSource,
    /now - previous\.time > BOARD_DOUBLE_TAP_MS/,
  );
  assert.match(finishSource, /const completedTap = completedNormally/);
  assert.match(
    finishSource,
    /else if \(completedTap\)[\s\S]*?isDraftPassiveDoubleTrack\(track\)/,
  );
  assert.match(
    finishSource,
    /A canceled touch or lost capture[\s\S]*?lastBoardTapRef\.current = null/,
  );
  assert.match(
    source,
    /onPointerUp=\{\(event\) => finishGesture\(event, true\)\}/,
  );
  assert.match(
    source,
    /onPointerCancel=\{\(event\) => finishGesture\(event, false\)\}/,
  );
  assert.match(
    source,
    /onLostPointerCapture=\{\(event\) =>[\s\S]*?finishGesture\(event, false\)/,
  );
  assert.match(
    finishSource,
    /setTracks\(gesture\.base\);[\s\S]*?"Double-click the double track to rotate it\."[\s\S]*?"Double-tap the double track to rotate it\."[\s\S]*?return;/,
  );
  assert.match(finishSource, /rotateDraftPassiveDoubleTrack\(/);
  assert.match(finishSource, /singleTileAction = "rotate"/);
  assert.match(finishSource, /track && isDraftSwitch\(track\)/);
  assert.match(finishSource, /gesture\.pointerType === "mouse"/);
  assert.match(
    source,
    /activateCell[\s\S]*?isDraftPassiveDoubleTrack\(track\)[\s\S]*?rotateDraftPassiveDoubleTrack\(puzzle, tracks, point\)/,
  );
  assert.match(
    source,
    /event\.key === "Enter" \|\| event\.key === " "[\s\S]*?activateCell\(point\)/,
  );
  assert.match(
    source,
    /aria-keyshortcuts=\{[\s\S]*?isDraftPassiveDoubleTrack\(track\)[\s\S]*?isDraftCrossing\(track\)[\s\S]*?"Enter Space"/,
  );
});

test("starter title list renders compact chapters without changing legacy lists", async () => {
  const [source, css] = await Promise.all([
    readFile(new URL("../app/TrainyardGame.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);

  assert.match(source, /activeCampaign\.id === STARTER_CAMPAIGN_ID/);
  assert.match(source, /starterChapterGroups\.every\(\(group\) => group\.tag !== null\)/);
  assert.match(source, />\s*Chapter \{group\.chapterNumber\}\s*</);
  assert.match(source, /start=\{group\.startIndex \+ 1\}/);
  assert.match(
    source,
    /className=\{`level-list\$\{activeCampaign\.localOnly \? " legacy-level-list" : ""\}`\}/,
  );
  assert.match(
    css,
    /\.chaptered-level-list\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/s,
  );
  assert.match(
    css,
    /\.level-chapter-list\s*\{[^}]*grid-template-columns:\s*repeat\(2,/s,
  );
});

test("progress reset is confirmed, targeted, and keeps preferences and content", async () => {
  const [source, controlSource, progressSource] = await Promise.all([
    readFile(new URL("../app/TrainyardGame.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ClearProgressControl.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/progress.ts", import.meta.url), "utf8"),
  ]);

  assert.match(source, /<ClearProgressControl/);
  assert.match(source, /onConfirm=\{clearAllProgress\}/);
  assert.match(source, /ready=\{sessionReady\}/);
  assert.match(controlSource, /aria-expanded=\{expanded\}/);
  assert.match(controlSource, /id="progress-tools-panel" hidden=\{!expanded\}/);
  assert.match(controlSource, /aria-expanded=\{confirming\}/);
  assert.match(controlSource, /disabled=\{!ready\}/);
  assert.match(controlSource, /role="group"/);
  assert.match(controlSource, />\s*Yes, start over\s*</);
  assert.match(controlSource, />\s*No, keep playing\s*</);
  assert.match(
    controlSource,
    /requestAnimationFrame\(\(\) => setConfirming\(false\)\)/,
  );
  assert.doesNotMatch(source + controlSource, /window\.confirm|showModal/);
  assert.doesNotMatch(controlSource, /<details|<summary/);
  assert.doesNotMatch(controlSource, /\.focus\(/);
  assert.match(source, /clearSavedGameplayProgress\(localStorage\)/);
  assert.match(
    controlSource,
    /className="home-notice" role="status" aria-live="polite"/,
  );
  assert.match(source, /setActiveCampaignId\(STARTER_CAMPAIGN_ID\)/);
  assert.match(source, /setActivePuzzleIndex\(0\)/);
  assert.match(source, /setTool\("draw"\)/);
  assert.match(progressSource, /key\.startsWith\(DRAFT_STORAGE_PREFIX\)/);
  assert.match(progressSource, /user-installed legacy pack is left intact/);
  assert.doesNotMatch(progressSource, /\.clear\(/);
});

test("touch gestures keep pointer capture optional and erase as a stable brush", async () => {
  const [source, captureSource] = await Promise.all([
    readFile(new URL("../app/TrainyardGame.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/pointerCapture.ts", import.meta.url), "utf8"),
  ]);

  assert.match(
    source,
    /event\.pointerType === "mouse"[\s\S]*?safelySetPointerCapture/,
  );
  assert.doesNotMatch(
    source,
    /event\.currentTarget\.(?:set|has|release)PointerCapture/,
  );
  assert.match(
    source,
    /eraseDraftCells\(puzzle, gesture\.base, gesture\.path\)/,
  );
  assert.match(source, /onPointerLeave=\{finishUncapturedMouseGesture\}/);
  assert.match(
    source,
    /gesture\?\.captureFailed[\s\S]*?finishGesture\(event, false\)/,
  );
  assert.match(captureSource, /try \{[\s\S]*?setPointerCapture/);
  assert.match(captureSource, /catch \{[\s\S]*?return false/);
});

test("only keyboard board navigation moves focus imperatively", async () => {
  const source = await readFile(
    new URL("../app/TrainyardGame.tsx", import.meta.url),
    "utf8",
  );

  assert.equal((source.match(/\.focus\s*\(/g) ?? []).length, 1);
  assert.match(
    source,
    /if \(nextCell\?\.isConnected\) \{[\s\S]*?try \{[\s\S]*?nextCell\.focus\(\);[\s\S]*?catch \{/,
  );
  assert.doesNotMatch(source, /homeHeadingRef|gameHeadingRef|autoFocus/);
});

test("the import panel precedes the puzzle list and links to the external JSON file", async () => {
  const html = (await (await fetchApp("/", "text/html")).text()).replaceAll("<!-- -->", "");
  const start = html.indexOf('id="import"');
  assert.ok(start >= 0 && start < html.indexOf('id="level-list"'));
  const panel = html.slice(start, html.indexOf('id="level-list"'));
  assert.match(panel, /Import original Trainyard puzzles/);
  assert.match(panel, /href="https:\/\/github\.com\/micoloth\/OpenTrainyard\/blob\/main\/assets\/all_puzzles_clean_ordered\.json"/);
  assert.match(panel, /Download raw file/);
  assert.match(panel, /Choose a JSON file or drop it here/);
  assert.match(panel, /Paste JSON instead/);
  assert.doesNotMatch(panel, /class="legacy-install-button"/);
  for (const root of [publicRoot, builtClientRoot]) {
    for (const folder of ["", "assets/", "packs/starter/"]) {
      await assert.rejects(access(new URL(folder + "all_puzzles_clean_ordered.json", root)), {
        code: "ENOENT",
      });
    }
  }
});

test("legacy campaigns are explicit local-file installs with scoped navigation", async () => {
  const [source, progressSource, legacySource, css] = await Promise.all([
    readFile(new URL("../app/TrainyardGame.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/progress.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/legacyPack.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);

  assert.match(
    progressSource,
    /opentrainyard:active-content:v2/,
  );
  assert.match(
    progressSource,
    /opentrainyard:active-puzzle:v1/,
  );
  assert.match(source, /role="tablist"/);
  assert.match(source, /Starter/);
  assert.match(source, /Regular puzzles/);
  assert.match(source, /Express puzzles/);
  assert.match(source, /Bonus puzzles/);
  assert.match(
    source,
    /nextIndex >= activeCampaign\.puzzles\.length/,
  );
  assert.match(source, /activeCampaign\.puzzles\.map/);
  assert.match(source, /previewLegacyInventory/);
  assert.match(source, /importLegacyPuzzleMap\(context\.id, parsedMap\)/);
  assert.match(source, /legacyFileInputRef/);
  assert.match(source, /fileInputRef/);
  assert.match(source, /Install on this browser/);
  assert.match(source, /Nothing is uploaded/);
  assert.match(source, /never fetched/);
  assert.match(source, /rights are not verified/i);
  assert.match(source, /Unknown · NOASSERTION/);
  assert.match(
    source,
    /await repository\.install\([\s\S]*?saveCurrentDraft\(\);[\s\S]*?if \(activeCampaign\.id !== STARTER_CAMPAIGN_ID\) \{[\s\S]*?setDraftReady\(false\);[\s\S]*?setTracks\(\[\]\);[\s\S]*?setActiveCampaignId\(STARTER_CAMPAIGN_ID\);[\s\S]*?setActivePuzzleIndex\(0\);[\s\S]*?\}[\s\S]*?setCampaigns\(campaignsFromInstalledPack\(nextInstalled\)\)/,
  );
  assert.doesNotMatch(source, /dangerouslySetInnerHTML/);
  assert.doesNotMatch(legacySource, /\bfetch\s*\(/);
  assert.match(css, /\.campaign-tabs\s*\{/);
  assert.match(css, /\.legacy-preview-facts\s*\{/);
});

test("empty replays terminate without reporting engine unavailability as a crash", async () => {
  const source = await readFile(
    new URL("../app/TrainyardGame.tsx", import.meta.url),
    "utf8",
  );

  assert.match(
    source,
    /\(journey\.consumed \|\| journey\.destination\)[\s\S]*?index === sampleCount/,
  );
  assert.match(
    source,
    /nextPlan\.status === "invalid"[\s\S]*?\? "unavailable"[\s\S]*?: "crashed"/,
  );
  assert.match(source, /Engine unavailable ·/);
});

test("all switches expose their active route and replay after departure", async () => {
  const [source, glyphSource, css] = await Promise.all([
    readFile(new URL("../app/TrainyardGame.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/TrackGlyph.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);

  assert.doesNotMatch(source, /junctionRole=\{/);
  assert.doesNotMatch(source, /Combiner junction/);
  assert.match(
    source,
    /setAnnouncement\(\s*`\$\{cue\.trainCount\} trains combined into \$\{cue\.color\}\.`/,
  );
  assert.match(
    source,
    /switchChangeDelayMs\(change\.tick,\s*MOTION_STEP_MS\)/,
  );
  assert.doesNotMatch(source, /change\.tick\s*-\s*1/);
  assert.match(glyphSource, /track-stack-switch/);
  assert.doesNotMatch(glyphSource + css, /track-(?:stack-)?combiner/);
  assert.match(source, /gesture\.pointerType === "mouse"/);
  assert.match(source, /Double-click the switch/);
});

test("splitters use a readable scissors glyph with directional ports", async () => {
  const [source, css] = await Promise.all([
    readFile(new URL("../app/FixedFeatureGlyph.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);

  assert.match(source, /className="splitter-scissors-icon"/);
  assert.match(source, /"\\u2702\\uFE0E"/);
  assert.doesNotMatch(source, /splitter-count/);
  assert.match(source, /splitter-input-port/);
  assert.match(source, /splitter-output-port/);
  assert.match(css, /\.splitter-scissors-icon\s*\{/);
  assert.doesNotMatch(css, /\.splitter-count\s*\{/);
});

test("speed control is large, transient, and natively accessible", async () => {
  const [source, css] = await Promise.all([
    readFile(new URL("../app/TrainyardGame.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);

  assert.match(source, /const MIN_SPEED = 0\.5;/);
  assert.match(source, /const MAX_SPEED = 4;/);
  assert.doesNotMatch(source, /SPEED_STEP/);
  assert.match(
    source,
    /id="train-speed"[\s\S]*?type="range"[\s\S]*?min=\{MIN_SPEED\}[\s\S]*?max=\{MAX_SPEED\}[\s\S]*?step="any"/,
  );
  assert.match(source, /onChange=\{adjustSpeed\}/);
  assert.match(source, /aria-labelledby="speed-label"/);
  assert.match(source, /times normal speed/);
  assert.match(source, /className="speed-feedback"/);
  assert.match(
    source,
    /window\.setTimeout\(\(\) => \{[\s\S]*?setSpeedNotice\(null\);[\s\S]*?\}, 900\)/,
  );

  assert.match(
    css,
    /\.speed-control input\[type="range"\]\s*\{[^}]*min-height:\s*44px/s,
  );
  assert.match(css, /\.speed-feedback\s*\{[^}]*position:\s*absolute/s);
  assert.match(
    css,
    /\.speed-feedback\s*\{[^}]*bottom:\s*calc\(100% \+ 0\.42rem\)/s,
  );
  assert.match(css, /\.speed-feedback\s*\{[^}]*pointer-events:\s*none/s);
  assert.doesNotMatch(css, /\.speed-feedback\s*\{[^}]*top:\s*-2\.1rem/s);
});

test("stations show plain color manifests and grey delivered requirements", async () => {
  const [source, featureSource, css] = await Promise.all([
    readFile(new URL("../app/TrainyardGame.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/FixedFeatureGlyph.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);

  assert.doesNotMatch(source, /\bsymbol:/);
  assert.doesNotMatch(source, /colorSymbol/);
  assert.match(source, /queue\.length > 1 \? " multi-station"/);
  assert.match(source, /required\.length > 1[\s\S]*?" multi-station"/);
  assert.match(source, /goalProgress\(fixedPiece\.required, arrivals\)/);
  assert.doesNotMatch(source, /goalState\?\.displayColor/);
  assert.doesNotMatch(source, /goalState\?\.nextIndex/);
  assert.match(source, /className={`station-color\$\{received \? " received" : ""\}`}/);
  assert.match(source, /className="start-disc" \/>/);
  assert.doesNotMatch(source, /station-train|train-symbol/);
  assert.match(featureSource, /className="painter-brush"/);
  assert.match(featureSource, /className="painter-brush-bristles"/);
  assert.doesNotMatch(
    css,
    /\.multi-station :is\(\.start-disc, \.goal-ring\)\s*\{[^}]*display:\s*none/s,
  );
  assert.match(
    css,
    /\.multi-station \.station-colors\s*\{[^}]*top:\s*50%[^}]*left:\s*50%/s,
  );
  assert.match(
    css,
    /\.multi-station:is\(\.has-port-left, \.has-port-right\):not\(\.has-port-top\):not\(\.has-port-bottom\) \.station-colors\s*\{[^}]*top:\s*auto[^}]*bottom:\s*4%[^}]*left:\s*50%[^}]*transform:\s*translateX\(-50%\)/s,
  );
  assert.match(
    css,
    /\.station-color\s*\{[^}]*border:\s*2px solid var\(--paper-strong\)[^}]*background:\s*var\(--train-color\)/s,
  );
  assert.match(
    css,
    /\.station-color\.received\s*\{[^}]*background:\s*#69736d[^}]*filter:\s*saturate\(0\)/s,
  );
  assert.doesNotMatch(css, /\.station-color\.next\s*\{/);
  assert.match(
    css,
    /\.goal-celebration::before\s*\{[^}]*border:\s*4px solid var\(--train-color\)/s,
  );
});

test("serves a valid installable web app manifest", async () => {
  const response = await fetchApp(
    "/manifest.webmanifest",
    "application/manifest+json",
  );
  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("content-type") ?? "",
    /^application\/manifest\+json\b/i,
  );

  const manifest = await response.json();
  assert.equal(manifest.name, "OpenTrainyard");
  assert.equal(typeof manifest.short_name, "string");
  assert.ok(manifest.short_name.length > 0 && manifest.short_name.length <= 12);
  assert.equal(
    manifest.description,
    "Open, mobile-first railway-routing puzzles for the web.",
  );
  assert.doesNotMatch(manifest.description, /Draw the line\. Run the yard\./);
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.background_color, "#102421");
  assert.equal(manifest.theme_color, "#102421");
  assert.deepEqual(
    manifest.icons.map(({ src, sizes, type }) => ({ src, sizes, type })),
    [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  );
});

test("ships the generated app assets, content pack, WASM, and service worker", async () => {
  const packManifest = await readJson(
    new URL("packs/starter/manifest.json", publicRoot),
  );
  assert.equal(
    packManifest.files.some(({ path }) => path === "puzzles.csv"),
    false,
  );
  await assert.rejects(
    access(new URL("packs/starter/puzzles.csv", publicRoot)),
    { code: "ENOENT" },
  );
  const staticFiles = [
    "apple-touch-icon.png",
    "favicon.png",
    "icon-192.png",
    "icon-512.png",
    "og-855d5c63.png",
    "og.png",
    "sw.js",
    "packs/starter/manifest.json",
    ...packManifest.files.map(({ path }) => `packs/starter/${path}`),
    "wasm/trainyard_core.js",
    "wasm/trainyard_core_bg.wasm",
  ];

  for (const path of staticFiles) {
    const source = await stat(new URL(path, publicRoot));
    const built = await stat(new URL(path, builtClientRoot));
    assert.ok(source.isFile() && source.size > 0, `${path} is empty in public`);
    assert.equal(
      built.size,
      source.size,
      `${path} changed while being copied to dist`,
    );
  }

  const expectedPngSizes = new Map([
    ["favicon.png", [64, 64]],
    ["apple-touch-icon.png", [180, 180]],
    ["icon-192.png", [192, 192]],
    ["icon-512.png", [512, 512]],
    ["og-855d5c63.png", [1200, 630]],
    ["og.png", [1200, 630]],
  ]);
  for (const [path, [width, height]] of expectedPngSizes) {
    const png = await readFile(new URL(path, builtClientRoot));
    assert.deepEqual(
      [...png.subarray(0, 8)],
      [137, 80, 78, 71, 13, 10, 26, 10],
      `${path} is not a PNG`,
    );
    assert.equal(png.readUInt32BE(16), width, `${path} has the wrong width`);
    assert.equal(png.readUInt32BE(20), height, `${path} has the wrong height`);
  }

  const wasm = await readFile(
    new URL("wasm/trainyard_core_bg.wasm", builtClientRoot),
  );
  assert.deepEqual([...wasm.subarray(0, 4)], [0, 97, 115, 109]);

  const serviceWorker = await readFile(new URL("sw.js", builtClientRoot), "utf8");
  assert.match(serviceWorker, /addEventListener\(["']install["']/);
  assert.match(serviceWorker, /addEventListener\(["']activate["']/);
  assert.match(serviceWorker, /addEventListener\(["']fetch["']/);
  assert.match(serviceWorker, /opentrainyard-shell-v18/);
  assert.match(serviceWorker, /GET_OFFLINE_RELEASE/);
  assert.match(serviceWorker, /trainyard_core_bg\.wasm/);
  assert.match(serviceWorker, /PACK_MANIFEST_PATH/);
  assert.match(serviceWorker, /manifest\.files/);
});

test("starter pack hashes are valid and every reference route solves in WASM", async () => {
  const manifest = await readJson(new URL("manifest.json", packRoot));
  assert.equal(manifest.id, "starter:pack");
  assert.deepEqual(manifest.compatibleRulesets, ["classic@1"]);
  assert.equal(manifest.version, "1.12.0");

  for (const entry of manifest.files) {
    const fileUrl = new URL(entry.path, packRoot);
    assert.equal((await stat(fileUrl)).size, entry.byteLength);
    assert.equal(`sha256:${await sha256(fileUrl)}`, entry.sha256);
  }

  const [collection, catalog, wasmCore] = await Promise.all([
    readJson(new URL("collections/beginner.collection.json", packRoot)),
    readJson(new URL("catalog.json", packRoot)),
    loadWasmCore(),
  ]);
  assert.equal(collection.entries.length, 42);
  assert.deepEqual(
    catalog.puzzles.map(({ id }) => id),
    collection.entries.map(({ puzzleId }) => puzzleId),
  );
  assert.deepEqual(
    collection.entries.slice(5, 14).map(({ puzzleId }) => puzzleId),
    [
      "starter:saffron-passage",
      "starter:tricolor-slalom",
      "starter:crossing-paths",
      "starter:cross-town",
      "starter:signal-steps",
      "starter:alternating-junction",
      "starter:two-tone-turnout",
      "starter:branching-yard",
      "starter:rockline-manifest",
    ],
  );

  const filesById = new Map(manifest.files.map((entry) => [entry.id, entry]));
  for (const entry of collection.entries) {
    const puzzleRecord = filesById.get(entry.puzzleId);
    const solutionRecord = filesById.get(entry.recommendedSolutionId);
    assert.equal(puzzleRecord?.documentType, "puzzle");
    assert.equal(solutionRecord?.documentType, "solution");

    const puzzleUrl = new URL(puzzleRecord.path, packRoot);
    const solutionUrl = new URL(solutionRecord.path, packRoot);
    const [puzzleJson, solutionJson, puzzle, solution] = await Promise.all([
      readFile(puzzleUrl, "utf8"),
      readFile(solutionUrl, "utf8"),
      readJson(puzzleUrl),
      readJson(solutionUrl),
    ]);

    assert.equal(puzzle.contentHash, entry.puzzleHash);
    assert.equal(solution.puzzleId, puzzle.id);
    assert.equal(solution.puzzleHash, puzzle.contentHash);
    assert.equal(solution.contentHash, entry.recommendedSolutionHash);

    const result = JSON.parse(
      wasmCore.run_solution_json(puzzleJson, solutionJson, 128),
    );
    assert.equal(result.status, "solved", puzzle.title);
    if (Object.hasOwn(solution.metrics, "ticks")) {
      assert.equal(result.ticks, solution.metrics.ticks, puzzle.title);
    }
    assert.equal(result.trackCount, solution.metrics.trackCells, puzzle.title);
    assert.equal(
      result.doubleTrackCount,
      solution.tracks.filter(({ segments }) => segments.length === 2).length,
      puzzle.title,
    );
    const expectedColors = puzzle.pieces
      .filter(({ kind }) => kind === "goal")
      .flatMap(({ required }) => required)
      .sort();
    const deliveredColors = result.events
      .filter(({ kind }) => kind === "delivered")
      .map(({ color }) => color)
      .sort();
    assert.deepEqual(
      deliveredColors,
      expectedColors,
      `${puzzle.title} delivered the wrong train set`,
    );
    if (puzzle.id === "starter:scissor-school") {
      const branchJourneys = journeysFromWasmEvents(
        puzzle,
        result.events,
      ).filter(({ destination }) => destination);
      assert.equal(branchJourneys.length, 2);
      assert.equal(
        branchJourneys[0].emittedTick,
        branchJourneys[1].emittedTick,
      );
      assert.equal(
        branchJourneys[0].path.length,
        branchJourneys[1].path.length,
      );
      assert.deepEqual(branchJourneys[0].path[0], branchJourneys[1].path[0]);
    }
    if (puzzle.tags.includes("merging")) {
      const expectedMergeCounts = new Map([
        ["starter:red-reunion", 1],
        ["starter:red-delay", 1],
        ["starter:rockbeat", 1],
        ["starter:triple-reunion", 2],
        ["starter:choose-the-join", 2],
        ["starter:red-conveyor", 3],
        ["starter:green-junction", 1],
        ["starter:orange-descent", 1],
        ["starter:purple-confluence", 1],
        ["starter:green-timing", 1],
        ["starter:purple-press", 3],
        ["starter:mirror-recipes", 2],
        ["starter:primary-schedule", 3],
        ["starter:brush-and-blend", 1],
        ["starter:split-and-blend", 1],
      ]);
      const mergeEvents = result.events.filter(
        ({ kind }) => kind === "mixed",
      );
      assert.equal(
        mergeEvents.length,
        expectedMergeCounts.get(puzzle.id),
        `${puzzle.title} produced the wrong number of mixing events`,
      );
      assert.ok(
        mergeEvents.every(
          ({ trainIds, colors, message }) =>
            (Array.isArray(trainIds) && new Set(trainIds).size === 2) ||
            (message === "center collision" &&
              Array.isArray(colors) &&
              colors.length === 2),
        ),
        `${puzzle.title} must record the two inputs to every mixing event`,
      );
      assert.ok(
        mergeEvents.every(({ color }) => expectedColors.includes(color)),
        `${puzzle.title} produced a color its goals do not accept`,
      );
    }
    if (puzzle.id === "starter:green-crossing") {
      const crossingMix = result.events.filter(
        ({ kind, message }) => kind === "mixed" && message === "center collision",
      );
      assert.deepEqual(
        crossingMix.map(({ color, colors }) => ({ color, colors })),
        [{ color: "green", colors: ["blue", "yellow"] }],
      );
    }
  }
});
