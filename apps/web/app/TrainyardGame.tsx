"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  areAdjacent,
  buildTrainMotionPath,
  fixedPieceAt,
  getGoals,
  getOutlets,
  importLegacyPuzzleMap,
  loadEngine,
  pointKey,
  sampleTrainMotionPath,
  samePoint,
  type EngineAdapter,
  type MergeCue,
  type MotionPoint,
  type Point,
  type Puzzle,
  type Side,
  type SimulationPlan,
  type TrainColor,
  type TrainJourney,
} from "./engine";
import { STARTER_CATALOG } from "./content";
import { groupStarterCampaignPuzzles } from "./campaignChapters";
import {
  LEGACY_COLLECTION_ORDER,
  LEGACY_INVENTORY_BYTE_LIMIT,
  LEGACY_INVENTORY_ROW_COUNT,
  openLegacyPackRepository,
  previewLegacyInventory,
  type InstalledLegacyPack,
  type LegacyCategory,
  type LegacyPackPreview,
  type LegacyPackRepository,
} from "./legacyPack";
import {
  ACTIVE_CONTENT_KEY,
  DRAFT_STORAGE_PREFIX,
  LEGACY_ACTIVE_PUZZLE_KEY,
  LEGACY_FIRST_DELIVERY_KEY,
  clearSavedGameplayProgress,
  loadCompletedPuzzleKeys,
  puzzleCompletionKey,
} from "./progress";
import ClearProgressControl from "./ClearProgressControl";
import { goalProgress } from "./goalProgress";
import {
  DEV_NEXT_HOLD_MS,
  isLocalDevelopmentHost,
  isRapidSecondTap,
} from "./navigation";
import { safelySetPointerCapture } from "./pointerCapture";
import { switchChangeDelayMs } from "./replayTiming";
import {
  FixedFeatureGlyph,
  splitterOutputSides,
} from "./FixedFeatureGlyph";
import { TrackGlyph } from "./TrackGlyph";
import {
  appendDraftPathPoint,
  cycleDraftSwitch,
  describeDraftTrack,
  draftTrackAt,
  draftTrackCount,
  draftTracksToSolution,
  drawDraftPath,
  eraseDraftCell,
  eraseDraftCells,
  eraseDraftPath,
  isDraftCrossing,
  isDraftPassiveDoubleTrack,
  isDraftSwitch,
  legacyEdgesToDraftTracks,
  normalizeDraftTracks,
  rotateDraftPassiveDoubleTrack,
  solutionToDraftTracks,
  type DraftTrackCell,
} from "./tracks";

type Tool = "draw" | "erase";
type AppScreen = "home" | "game";
type Campaign = {
  id: string;
  label: string;
  title: string;
  description: string;
  puzzles: Puzzle[];
  localOnly: boolean;
};
type ActiveContent = {
  campaignId: string;
  puzzleId: string;
};
type LegacyPreviewFile = {
  fileName: string;
  fileSize: number;
  preview: LegacyPackPreview;
};
type LegacyImportPhase =
  | "idle"
  | "previewing"
  | "ready"
  | "installing"
  | "installed"
  | "error";
type SpeedNotice = {
  serial: number;
  value: number;
};
type RunState =
  | "idle"
  | "loading"
  | "running"
  | "paused"
  | "won"
  | "unavailable"
  | "crashed";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type Gesture = {
  base: DraftTrackCell[];
  captureFailed: boolean;
  path: Point[];
  last: Point | null;
  pointerId: number;
  pointerType: string;
  tool: Tool;
};

const PREFERENCES_KEY = "opentrainyard:preferences:v1";
const LEGACY_FIRST_DELIVERY_HASH =
  "sha256:20b3de00f5b4318c2252755d06a7a2840894837b77a76246e07b7f4b8c7c826b";
const OFFLINE_CACHE_NAME = "opentrainyard-shell-v18";
const MIN_SPEED = 0.5;
const MAX_SPEED = 4;
const MOTION_STEP_MS = 700;
const BOARD_DOUBLE_TAP_MS = 450;
const CURVE_SAMPLES_PER_TILE = 24;
const MAX_UNDO_STEPS = 100;
const STARTER_CAMPAIGN_ID = STARTER_CATALOG.collection.id;
const LEGACY_CAMPAIGN_IDS: Record<LegacyCategory, string> = {
  "Regular puzzles": "local-legacy:regular",
  "Express puzzles": "local-legacy:express",
  "Bonus puzzles": "local-legacy:bonus",
};
const SIDE_NAMES: Record<Side, string> = {
  top: "north",
  right: "east",
  bottom: "south",
  left: "west",
};
const OUTWARD_ARROWS: Record<Side, string> = {
  top: "↑",
  right: "→",
  bottom: "↓",
  left: "←",
};
const INWARD_ARROWS: Record<Side, string> = {
  top: "↓",
  right: "←",
  bottom: "↑",
  left: "→",
};
const SIDE_ANGLES: Record<Side, number> = {
  top: -90,
  right: 0,
  bottom: 90,
  left: 180,
};
const TRAIN_COLORS: Record<
  TrainColor,
  { fill: string; dark: string }
> = {
  red: { fill: "#e95843", dark: "#9f2f28" },
  blue: { fill: "#39aeca", dark: "#246f84" },
  yellow: { fill: "#efc94a", dark: "#98751c" },
  orange: { fill: "#ef8a3b", dark: "#9b4b1e" },
  green: { fill: "#46a875", dark: "#276c4a" },
  purple: { fill: "#9b72cf", dark: "#62418d" },
  brown: { fill: "#91694c", dark: "#593d2b" },
};

type TrainStyle = CSSProperties & {
  "--train-color": string;
  "--train-color-dark": string;
  "--train-left"?: string;
  "--train-top"?: string;
  "--train-angle"?: string;
};

function colorStyle(color: TrainColor): TrainStyle {
  return {
    "--train-color": TRAIN_COLORS[color].fill,
    "--train-color-dark": TRAIN_COLORS[color].dark,
  };
}

function mergeCueKey(cue: MergeCue, index: number): string {
  return `${cue.tick}:${cue.x},${cue.y}:${index}`;
}

const STARTER_CAMPAIGN: Campaign = {
  id: STARTER_CAMPAIGN_ID,
  label: "Starter",
  title: STARTER_CATALOG.collection.title,
  description: STARTER_CATALOG.collection.description,
  puzzles: STARTER_CATALOG.puzzles,
  localOnly: false,
};

function campaignsFromInstalledPack(
  installed: InstalledLegacyPack | null,
): Campaign[] {
  if (!installed) return [STARTER_CAMPAIGN];
  const puzzlesById = new Map(
    installed.puzzles.map((candidate) => [candidate.id, candidate]),
  );
  const imported = LEGACY_COLLECTION_ORDER.flatMap((category) => {
    const collection = installed.collections.find(
      (candidate) => candidate.id === LEGACY_CAMPAIGN_IDS[category],
    );
    if (!collection) return [];
    const puzzles = collection.entries.flatMap((entry) => {
      const candidate = puzzlesById.get(entry.puzzleId);
      return candidate?.contentHash === entry.puzzleHash ? [candidate] : [];
    });
    if (puzzles.length === 0) return [];
    return [
      {
        id: collection.id,
        label: category.replace(/ puzzles$/, ""),
        title: collection.title,
        description: collection.description,
        puzzles,
        localOnly: true,
      } satisfies Campaign,
    ];
  });
  return [STARTER_CAMPAIGN, ...imported];
}

function parseActiveContent(raw: string | null): ActiveContent | null {
  if (!raw) return null;
  const value = JSON.parse(raw) as Partial<ActiveContent>;
  if (
    typeof value.campaignId !== "string" ||
    typeof value.puzzleId !== "string"
  ) {
    return null;
  }
  return {
    campaignId: value.campaignId,
    puzzleId: value.puzzleId,
  };
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function draftStorageKey(puzzle: Puzzle): string {
  return `${DRAFT_STORAGE_PREFIX}${puzzle.id}:${puzzle.contentHash}`;
}

function isValidSpeed(value: number): boolean {
  return (
    Number.isFinite(value) &&
    value >= MIN_SPEED &&
    value <= MAX_SPEED
  );
}

function fixedPieceName(
  puzzle: Puzzle,
  point: Point,
  arrivals: TrainColor[] = [],
): string | null {
  const piece = fixedPieceAt(puzzle, point);
  if (piece?.kind === "outlet") {
    return `${piece.queue.join(" and ")} start, exits ${SIDE_NAMES[piece.direction]}`;
  }
  if (piece?.kind === "goal") {
    const progress = goalProgress(piece.required, arrivals);
    const status = progress.complete
      ? `complete; ${progress.deliveredCount} of ${piece.required.length} delivered`
      : `${progress.deliveredCount} of ${piece.required.length} delivered; still accepts ${progress.remaining.join(
          " and ",
        )}`;
    return `${piece.required.join(" and ")} goal, ${status}, entry from ${piece.acceptedSides
      .map((side) => SIDE_NAMES[side])
      .join(" or ")}`;
  }
  if (piece?.kind === "rock") return "rock obstacle";
  if (piece?.kind === "painter") {
    return `${piece.color} paint station, fixed rail from ${SIDE_NAMES[piece.segment[0]]} to ${SIDE_NAMES[piece.segment[1]]}; every train leaves ${piece.color}`;
  }
  if (piece?.kind === "splitter") {
    return `scissors splitter, input from ${SIDE_NAMES[piece.inputSide]}, two outputs to ${splitterOutputSides(
      piece.inputSide,
    )
      .map((side) => SIDE_NAMES[side])
      .join(" and ")}`;
  }
  return null;
}

function cellLabel(
  puzzle: Puzzle,
  point: Point,
  tracks: DraftTrackCell[],
  arrivals: TrainColor[] = [],
): string {
  const fixed = fixedPieceName(puzzle, point, arrivals);
  if (fixedPieceAt(puzzle, point)?.kind === "rock") {
    return `Column ${point.x + 1}, row ${point.y + 1}. Rock obstacle. Tracks cannot be placed here.`;
  }
  const draftTrack = draftTrackAt(tracks, point);
  const track = draftTrack
    ? ` ${describeDraftTrack(draftTrack)}`
    : fixed
      ? ""
      : " Empty.";
  return `Column ${point.x + 1}, row ${point.y + 1}.${fixed ? ` ${fixed}.` : ""}${track}`;
}

function stepToward(from: Point, to: Point): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy) && dx !== 0) {
    return { x: from.x + Math.sign(dx), y: from.y };
  }
  return { x: from.x, y: from.y + Math.sign(dy) };
}

function traversedCells(from: Point, to: Point): Point[] {
  const cells: Point[] = [];
  let current = from;
  let guard = 0;
  while (!samePoint(current, to) && guard < 14) {
    current = stepToward(current, to);
    cells.push(current);
    guard += 1;
  }
  return cells;
}

function statusTone(runState: RunState): string {
  if (runState === "won") return "success";
  if (runState === "crashed") return "danger";
  if (
    runState === "running" ||
    runState === "paused" ||
    runState === "loading"
  ) {
    return "active";
  }
  return "neutral";
}

function markerFrame(
  puzzle: Puzzle,
  point: MotionPoint,
  offset: number,
  angle: number,
): Keyframe {
  return {
    left: `${(point.x / puzzle.width) * 100}%`,
    top: `${(point.y / puzzle.height) * 100}%`,
    transform: `translate(-50%, -50%) rotate(${angle}deg)`,
    opacity: 1,
    offset,
  };
}

function unwrapAngle(previous: number, next: number): number {
  let unwrapped = next;
  while (unwrapped - previous > 180) unwrapped -= 360;
  while (unwrapped - previous < -180) unwrapped += 360;
  return unwrapped;
}

function trainKeyframes(
  puzzle: Puzzle,
  journey: TrainJourney,
  outletDirection: Side,
  reducedMotion: boolean,
): Keyframe[] {
  const fallback = journey.path[0] ?? { x: 0, y: 0 };
  const route = journey.path.length > 0 ? journey.path : [fallback];
  const motionPath = buildTrainMotionPath(route, fallback);
  const sampleCount = Math.max(
    1,
    Math.ceil(motionPath.totalLength * CURVE_SAMPLES_PER_TILE),
  );
  let previousAngle = SIDE_ANGLES[outletDirection];
  return Array.from({ length: sampleCount + 1 }, (_, index) => {
    const progress = index / sampleCount;
    const pathIndex = Math.min(
      Math.max(0, journey.path.length - 1),
      Math.floor(progress * Math.max(0, journey.path.length - 1) + 1e-6),
    );
    const color =
      journey.colorChanges
        ?.filter((change) => change.pathIndex <= pathIndex)
        .at(-1)?.color ?? journey.color;
    const epsilon = 1 / Math.max(sampleCount * 2, 48);
    const before = sampleTrainMotionPath(
      motionPath,
      Math.max(0, progress - epsilon),
    );
    const after = sampleTrainMotionPath(
      motionPath,
      Math.min(1, progress + epsilon),
    );
    const tangent =
      Math.abs(after.x - before.x) + Math.abs(after.y - before.y) > 0
        ? (Math.atan2(after.y - before.y, after.x - before.x) * 180) / Math.PI
        : previousAngle;
    previousAngle = unwrapAngle(previousAngle, tangent);
    return {
      ...colorStyle(color),
      ...markerFrame(
        puzzle,
        sampleTrainMotionPath(motionPath, progress),
        progress,
        previousAngle,
      ),
      ...((journey.consumed || journey.destination) &&
      index === sampleCount
        ? { opacity: 0 }
        : {}),
      ...(reducedMotion ? { easing: "steps(1, end)" } : {}),
    } as Keyframe;
  });
}

export default function TrainyardGame() {
  const [screen, setScreen] = useState<AppScreen>("home");
  const [campaigns, setCampaigns] = useState<Campaign[]>([
    STARTER_CAMPAIGN,
  ]);
  const [activeCampaignId, setActiveCampaignId] = useState(
    STARTER_CAMPAIGN_ID,
  );
  const [activePuzzleIndex, setActivePuzzleIndex] = useState(0);
  const [tracks, setTracks] = useState<DraftTrackCell[]>([]);
  const [undoStack, setUndoStack] = useState<DraftTrackCell[][]>([]);
  const [tool, setTool] = useState<Tool>("draw");
  const [speed, setSpeed] = useState<number>(1);
  const [speedNotice, setSpeedNotice] = useState<SpeedNotice | null>(null);
  const [runState, setRunState] = useState<RunState>("idle");
  const [plan, setPlan] = useState<SimulationPlan | null>(null);
  const [goalArrivals, setGoalArrivals] = useState<
    Map<string, TrainColor[]>
  >(
    () => new Map(),
  );
  const [liveSwitches, setLiveSwitches] = useState<Map<string, number>>(
    () => new Map(),
  );
  const [liveTrainColors, setLiveTrainColors] = useState<
    Map<string, TrainColor>
  >(() => new Map());
  const [engineKind, setEngineKind] = useState<
    EngineAdapter["kind"] | "loading"
  >("loading");
  const [announcement, setAnnouncement] = useState(
    "Draw continuous tracks from START to matching GOAL stations.",
  );
  const [homeNotice, setHomeNotice] = useState<string | null>(null);
  const [keyboardAnchor, setKeyboardAnchor] = useState<Point | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [draftReady, setDraftReady] = useState(false);
  const [completedPuzzleKeys, setCompletedPuzzleKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const [online, setOnline] = useState(true);
  const [offlineReady, setOfflineReady] = useState(false);
  const [installPrompt, setInstallPrompt] =
    useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [installedLegacyPack, setInstalledLegacyPack] =
    useState<InstalledLegacyPack | null>(null);
  const [legacyPreviewFile, setLegacyPreviewFile] =
    useState<LegacyPreviewFile | null>(null);
  const [legacyImportPhase, setLegacyImportPhase] =
    useState<LegacyImportPhase>("idle");
  const [legacyImportError, setLegacyImportError] = useState<string | null>(
    null,
  );
  const [legacyStorageError, setLegacyStorageError] = useState<string | null>(
    null,
  );
  const [legacyRepositoryAvailable, setLegacyRepositoryAvailable] =
    useState(false);

  const boardRef = useRef<HTMLDivElement>(null);
  const trainMarkerRefs = useRef<Map<string, HTMLSpanElement>>(new Map());
  const mergeCueRefs = useRef<Map<string, HTMLSpanElement>>(new Map());
  const cellRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const legacyImportRef = useRef<HTMLDetailsElement>(null);
  const legacyPasteRef = useRef<HTMLTextAreaElement>(null);
  const legacyFileInputRef = useRef<HTMLInputElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const engineRef = useRef<EngineAdapter | null>(null);
  const legacyRepositoryRef = useRef<LegacyPackRepository | null>(null);
  const legacyPreviewRequestRef = useRef(0);
  const runRequestRef = useRef(0);
  const speedNoticeSerialRef = useRef(0);
  const speedNoticeTimerRef = useRef<number | null>(null);
  const nextHoldTimerRef = useRef<number | null>(null);
  const lastLockedNextTapRef = useRef(0);
  const suppressNextClickRef = useRef(false);
  const lastBoardTapRef = useRef<{
    action: "rotate" | "switch";
    key: string;
    time: number;
  } | null>(null);
  const trainAnimationRefs = useRef<Map<string, Animation>>(new Map());
  const replayCueAnimationRefs = useRef<Map<string, Animation>>(new Map());
  const completedJourneyIdsRef = useRef<Set<string>>(new Set());

  const activeCampaign =
    campaigns.find((campaign) => campaign.id === activeCampaignId) ??
    STARTER_CAMPAIGN;
  const puzzle =
    activeCampaign.puzzles[activePuzzleIndex] ??
    activeCampaign.puzzles[0] ??
    STARTER_CATALOG.puzzles[0];
  const currentPuzzleCompletionKey = puzzleCompletionKey(
    puzzle.id,
    puzzle.contentHash,
  );
  const hasNextPuzzle =
    activePuzzleIndex < activeCampaign.puzzles.length - 1;
  const currentPuzzleSolved =
    runState === "won" ||
    completedPuzzleKeys.has(currentPuzzleCompletionKey);
  const outlets = useMemo(() => getOutlets(puzzle), [puzzle]);
  const goals = useMemo(() => getGoals(puzzle), [puzzle]);
  const rockCount = useMemo(
    () => puzzle.pieces.filter((piece) => piece.kind === "rock").length,
    [puzzle],
  );
  const trainCount = useMemo(
    () => outlets.reduce((total, outlet) => total + outlet.queue.length, 0),
    [outlets],
  );
  const boardPoints = useMemo(
    () =>
      Array.from({ length: puzzle.width * puzzle.height }, (_, index) => ({
        x: index % puzzle.width,
        y: Math.floor(index / puzzle.width),
      })),
    [puzzle],
  );
  const tileCount = useMemo(
    () => draftTrackCount(tracks),
    [tracks],
  );
  useEffect(() => {
    let active = true;
    loadEngine().then((engine) => {
      if (!active) return;
      engineRef.current = engine;
      setEngineKind(engine.kind);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    let repository: LegacyPackRepository | null = null;

    const initializeSession = async () => {
      let requestedContent: ActiveContent | null = null;
      let startupMessage: string | null = null;

      try {
        setCompletedPuzzleKeys(loadCompletedPuzzleKeys(localStorage));
      } catch {
        startupMessage = "Saved puzzle completion could not be read.";
      }

      try {
        const raw =
          localStorage.getItem(PREFERENCES_KEY) ??
          localStorage.getItem(LEGACY_FIRST_DELIVERY_KEY);
        if (raw) {
          const saved = JSON.parse(raw) as {
            speed?: unknown;
          };
          if (
            typeof saved.speed === "number" &&
            isValidSpeed(saved.speed)
          ) {
            setSpeed(saved.speed);
          }
        }
      } catch {
        startupMessage = "Saved preferences could not be read.";
      }

      try {
        requestedContent = parseActiveContent(
          localStorage.getItem(ACTIVE_CONTENT_KEY),
        );
        if (!requestedContent) {
          const legacyPuzzleId = localStorage.getItem(
            LEGACY_ACTIVE_PUZZLE_KEY,
          );
          if (legacyPuzzleId) {
            requestedContent = {
              campaignId: STARTER_CAMPAIGN_ID,
              puzzleId: legacyPuzzleId,
            };
          }
        }
      } catch {
        startupMessage ??= "The last-open puzzle could not be restored.";
      }

      let installedPack: InstalledLegacyPack | null = null;
      let storageMessage: string | null = null;
      try {
        repository = await openLegacyPackRepository();
        installedPack = await repository.load();
      } catch (error) {
        if (repository) repository.close();
        repository = null;
        storageMessage =
          error instanceof Error
            ? error.message
            : "Local campaign storage is unavailable.";
      }

      if (!active) {
        repository?.close();
        return;
      }

      legacyRepositoryRef.current = repository;
      setLegacyRepositoryAvailable(Boolean(repository));
      let nextCampaigns = [STARTER_CAMPAIGN];
      try {
        nextCampaigns = campaignsFromInstalledPack(installedPack);
      } catch {
        installedPack = null;
        storageMessage =
          "The installed local campaign could not be read. Starter remains available.";
      }
      setLegacyStorageError(storageMessage);
      setInstalledLegacyPack(installedPack);
      setCampaigns(nextCampaigns);

      const requestedCampaign = requestedContent
        ? nextCampaigns.find(
            (campaign) => campaign.id === requestedContent?.campaignId,
          )
        : null;
      const requestedIndex = requestedCampaign
        ? requestedCampaign.puzzles.findIndex(
            (candidate) => candidate.id === requestedContent?.puzzleId,
          )
        : -1;
      if (requestedCampaign && requestedIndex >= 0) {
        setActiveCampaignId(requestedCampaign.id);
        setActivePuzzleIndex(requestedIndex);
      } else {
        setActiveCampaignId(STARTER_CAMPAIGN_ID);
        setActivePuzzleIndex(0);
      }
      if (startupMessage) setAnnouncement(startupMessage);
      setSessionReady(true);
    };

    void initializeSession();
    return () => {
      active = false;
      if (legacyRepositoryRef.current === repository) {
        legacyRepositoryRef.current = null;
      }
      repository?.close();
    };
  }, []);

  useEffect(() => {
    if (!sessionReady) return;
    try {
      localStorage.setItem(
        PREFERENCES_KEY,
        JSON.stringify({ speed }),
      );
    } catch {
      // The board remains playable if private browsing blocks local storage.
    }
  }, [sessionReady, speed]);

  useEffect(() => {
    if (!sessionReady) return;
    const frame = window.requestAnimationFrame(() => {
      setUndoStack([]);
      try {
        const raw =
          localStorage.getItem(draftStorageKey(puzzle)) ??
          (puzzle.id === "starter:first-delivery" &&
          puzzle.contentHash === LEGACY_FIRST_DELIVERY_HASH
            ? localStorage.getItem(LEGACY_FIRST_DELIVERY_KEY)
            : null);
        if (raw) {
          const saved = JSON.parse(raw) as {
            tracks?: unknown;
            edges?: unknown;
          };
          setTracks(
            Array.isArray(saved.tracks)
              ? normalizeDraftTracks(puzzle, saved.tracks)
              : legacyEdgesToDraftTracks(puzzle, saved.edges),
          );
        }
      } catch {
        setAnnouncement(
          `Your saved ${puzzle.title} draft could not be read; a fresh yard is open.`,
        );
      } finally {
        setDraftReady(true);
      }
    });

    return () => window.cancelAnimationFrame(frame);
  }, [puzzle, sessionReady]);

  useEffect(() => {
    if (!sessionReady || !draftReady) return;
    try {
      localStorage.setItem(
        draftStorageKey(puzzle),
        JSON.stringify({ tracks }),
      );
      localStorage.setItem(
        ACTIVE_CONTENT_KEY,
        JSON.stringify({
          campaignId: activeCampaign.id,
          puzzleId: puzzle.id,
        } satisfies ActiveContent),
      );
    } catch {
      // The board remains playable if private browsing blocks local storage.
    }
  }, [activeCampaign.id, draftReady, puzzle, sessionReady, tracks]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => setReducedMotion(media.matches);
    updateMotion();
    media.addEventListener("change", updateMotion);
    return () => media.removeEventListener("change", updateMotion);
  }, []);

  useEffect(
    () => () => {
      if (speedNoticeTimerRef.current !== null) {
        window.clearTimeout(speedNoticeTimerRef.current);
      }
      if (nextHoldTimerRef.current !== null) {
        window.clearTimeout(nextHoldTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    // Let the browser preserve touch focus. Programmatically focusing the
    // newly mounted heading can throw in mobile WebKit during a tap transition.
    document.title =
      screen === "home"
        ? "OpenTrainyard"
        : `${puzzle.title} · OpenTrainyard`;
  }, [puzzle.title, screen]);

  useEffect(() => {
    const updateNetwork = () => setOnline(navigator.onLine);
    let registration: ServiceWorkerRegistration | null = null;

    const requestOfflineRelease = () => {
      const workers = new Set<ServiceWorker | null | undefined>([
        navigator.serviceWorker.controller,
        registration?.active,
        registration?.waiting,
        registration?.installing,
      ]);
      for (const worker of workers) {
        worker?.postMessage({ type: "GET_OFFLINE_RELEASE" });
      }
    };
    const handleWorkerMessage = (event: MessageEvent<unknown>) => {
      const message = event.data as {
        type?: unknown;
        cacheName?: unknown;
      } | null;
      if (
        message?.type === "OFFLINE_RELEASE" &&
        message.cacheName === OFFLINE_CACHE_NAME
      ) {
        setOfflineReady(true);
      }
    };

    updateNetwork();
    window.addEventListener("online", updateNetwork);
    window.addEventListener("offline", updateNetwork);

    if (
      "serviceWorker" in navigator &&
      process.env.NODE_ENV === "production"
    ) {
      navigator.serviceWorker.addEventListener("message", handleWorkerMessage);
      navigator.serviceWorker.addEventListener(
        "controllerchange",
        requestOfflineRelease,
      );
      navigator.serviceWorker
        .register("./sw.js")
        .then((nextRegistration) => {
          registration = nextRegistration;
          return navigator.serviceWorker.ready;
        })
        .then(requestOfflineRelease)
        .catch(() => setOfflineReady(false));
    } else if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) =>
          Promise.all(
            registrations
              .filter(
                (candidate) =>
                  new URL(candidate.scope).origin === window.location.origin,
              )
              .map((candidate) => candidate.unregister()),
          ),
        )
        .catch(() => undefined);
      if ("caches" in window) {
        caches
          .keys()
          .then((keys) =>
            Promise.all(
              keys
                .filter((key) => key.startsWith("opentrainyard-"))
                .map((key) => caches.delete(key)),
            ),
          )
          .catch(() => undefined);
      }
    }

    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
      setAnnouncement("OpenTrainyard is installed and ready from your home screen.");
    };

    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("online", updateNetwork);
      window.removeEventListener("offline", updateNetwork);
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener(
          "message",
          handleWorkerMessage,
        );
        navigator.serviceWorker.removeEventListener(
          "controllerchange",
          requestOfflineRelease,
        );
      }
    };
  }, []);

  const markPuzzleComplete = useCallback((completedPuzzle: Puzzle) => {
    const key = puzzleCompletionKey(
      completedPuzzle.id,
      completedPuzzle.contentHash,
    );
    setCompletedPuzzleKeys((current) => {
      if (current.has(key)) return current;
      const next = new Set(current);
      next.add(key);
      return next;
    });
    try {
      localStorage.setItem(key, "1");
    } catch {
      // Completion still unlocks this session when storage is unavailable.
    }
  }, []);

  useEffect(() => {
    if (!plan) return;

    completedJourneyIdsRef.current = new Set();
    const animations = new Map<string, Animation>();
    const replayCueAnimations = new Map<string, Animation>();

    for (const journey of plan.journeys) {
      const marker = trainMarkerRefs.current.get(journey.id);
      const outlet =
        outlets.find((candidate) => samePoint(candidate, journey.path[0])) ??
        outlets[0];
      if (!marker || !outlet) continue;

      const duration = reducedMotion
        ? 1
        : Math.max(1, (journey.path.length - 1) * MOTION_STEP_MS);
      const animation = marker.animate(
        trainKeyframes(
          puzzle,
          journey,
          journey.startDirection ?? outlet.direction,
          reducedMotion,
        ),
        {
          duration,
          delay: reducedMotion
            ? 0
            : Math.max(0, journey.emittedTick - 1) * MOTION_STEP_MS,
          easing: "linear",
          fill: "forwards",
        },
      );
      animation.pause();
      animation.onfinish = () => {
        if (trainAnimationRefs.current.get(journey.id) !== animation) return;
        completedJourneyIdsRef.current.add(journey.id);
        if (journey.destination) {
          setGoalArrivals((current) => {
            const next = new Map(current);
            const key = pointKey(journey.destination as Point);
            next.set(key, [
              ...(next.get(key) ?? []),
              journey.finalColor ?? journey.color,
            ]);
            return next;
          });
        }

        if (completedJourneyIdsRef.current.size === animations.size) {
          if (plan.status === "solved") {
            markPuzzleComplete(puzzle);
            setRunState("won");
            setAnnouncement(`Delivery complete. ${puzzle.title} is solved.`);
          } else {
            setRunState("crashed");
            setAnnouncement(plan.message);
          }
        }
      };
      animations.set(journey.id, animation);
    }
    trainAnimationRefs.current = animations;

    const board = boardRef.current;
    if (board) {
      plan.switchChanges.forEach((change, index) => {
        const animation = board.animate(
          [{ opacity: 1 }, { opacity: 1 }],
          {
            duration: 1,
            delay: reducedMotion
              ? 0
              : switchChangeDelayMs(change.tick, MOTION_STEP_MS),
            fill: "both",
          },
        );
        animation.pause();
        animation.onfinish = () => {
          setLiveSwitches((current) => {
            const next = new Map(current);
            next.set(pointKey(change), change.active);
            return next;
          });
        };
        replayCueAnimations.set(`switch:${pointKey(change)}:${index}`, animation);
      });
      plan.journeys.forEach((journey) => {
        journey.colorChanges?.slice(1).forEach((change, index) => {
          const animation = board.animate(
            [{ opacity: 1 }, { opacity: 1 }],
            {
              duration: 1,
              delay: reducedMotion
                ? 0
                : Math.max(
                    0,
                    journey.emittedTick - 1 + change.pathIndex,
                  ) * MOTION_STEP_MS,
              fill: "both",
            },
          );
          animation.pause();
          animation.onfinish = () => {
            setLiveTrainColors((current) => {
              const next = new Map(current);
              next.set(journey.id, change.color);
              return next;
            });
          };
          replayCueAnimations.set(`color:${journey.id}:${index}`, animation);
        });
      });
      plan.mergeCues.forEach((cue, index) => {
        const key = mergeCueKey(cue, index);
        const animationKey = `merge:${key}`;
        const marker = mergeCueRefs.current.get(key);
        if (!marker) return;
        const animation = marker.animate(
          [
            {
              opacity: 0,
              transform: "translate(-50%, -50%) scale(0.35)",
            },
            {
              opacity: 1,
              transform: "translate(-50%, -50%) scale(1.12)",
              offset: 0.38,
            },
            {
              opacity: 0,
              transform: "translate(-50%, -50%) scale(1.75)",
            },
          ],
          {
            duration: reducedMotion ? 1 : 560,
            delay: reducedMotion
              ? 0
              : Math.max(0, cue.tick) * MOTION_STEP_MS,
            easing: "cubic-bezier(0.2, 0.9, 0.25, 1)",
            fill: "both",
          },
        );
        animation.pause();
        animation.onfinish = () => {
          if (
            replayCueAnimationRefs.current.get(animationKey) !== animation
          ) {
            return;
          }
          setAnnouncement(
            `${cue.trainCount} trains combined into ${cue.color}.`,
          );
        };
        replayCueAnimations.set(animationKey, animation);
      });
    }
    replayCueAnimationRefs.current = replayCueAnimations;

    return () => {
      for (const animation of animations.values()) {
        animation.onfinish = null;
        animation.cancel();
      }
      if (trainAnimationRefs.current === animations) {
        trainAnimationRefs.current = new Map();
      }
      for (const animation of replayCueAnimations.values()) {
        animation.onfinish = null;
        animation.cancel();
      }
      if (replayCueAnimationRefs.current === replayCueAnimations) {
        replayCueAnimationRefs.current = new Map();
      }
    };
  }, [markPuzzleComplete, outlets, plan, puzzle, reducedMotion]);

  useEffect(() => {
    if (!plan) return;
    for (const animation of trainAnimationRefs.current.values()) {
      animation.updatePlaybackRate(speed);
      if (runState === "running") {
        animation.play();
      } else if (runState === "paused" || runState === "loading") {
        animation.pause();
      }
    }
    for (const animation of replayCueAnimationRefs.current.values()) {
      animation.updatePlaybackRate(speed);
      if (runState === "running") {
        animation.play();
      } else if (runState === "paused" || runState === "loading") {
        animation.pause();
      }
    }
  }, [plan, runState, speed]);

  const resetSimulation = (message?: string) => {
    runRequestRef.current += 1;
    completedJourneyIdsRef.current = new Set();
    setRunState("idle");
    setPlan(null);
    setGoalArrivals(new Map());
    setLiveSwitches(new Map());
    setLiveTrainColors(new Map());
    if (message) setAnnouncement(message);
  };

  const applyTracks = (nextTracks: DraftTrackCell[], message?: string) => {
    const normalized = normalizeDraftTracks(puzzle, nextTracks);
    if (JSON.stringify(normalized) !== JSON.stringify(tracks)) {
      setUndoStack((history) => [
        ...history.slice(-(MAX_UNDO_STEPS - 1)),
        normalizeDraftTracks(puzzle, tracks),
      ]);
    }
    setTracks(normalized);
    resetSimulation(message ?? "Track updated.");
  };

  const undoTrackEdit = () => {
    const previous = undoStack.at(-1);
    if (!previous) return;
    setUndoStack((history) => history.slice(0, -1));
    setTracks(normalizeDraftTracks(puzzle, previous));
    setKeyboardAnchor(null);
    gestureRef.current = null;
    resetSimulation("Last track edit undone.");
  };

  useEffect(() => {
    const handleUndoShortcut = (event: globalThis.KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== "z" ||
        (!event.metaKey && !event.ctrlKey) ||
        event.shiftKey
      ) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest("input, textarea, select, [contenteditable='true']")
      ) {
        return;
      }
      if (screen !== "game" || undoStack.length === 0) return;
      event.preventDefault();
      undoTrackEdit();
    };
    window.addEventListener("keydown", handleUndoShortcut);
    return () => window.removeEventListener("keydown", handleUndoShortcut);
  });

  const saveCurrentDraft = () => {
    try {
      if (draftReady) {
        localStorage.setItem(
          draftStorageKey(puzzle),
          JSON.stringify({ tracks }),
        );
      }
    } catch {
      // Navigation remains available if private browsing blocks local storage.
    }
  };

  const selectPuzzle = (nextIndex: number) => {
    if (
      nextIndex < 0 ||
      nextIndex >= activeCampaign.puzzles.length ||
      nextIndex === activePuzzleIndex
    ) {
      return;
    }

    saveCurrentDraft();
    resetSimulation();
    setTool("draw");
    setDraftReady(false);
    setTracks([]);
    setUndoStack([]);
    setKeyboardAnchor(null);
    gestureRef.current = null;
    lastBoardTapRef.current = null;
    lastLockedNextTapRef.current = 0;
    setActivePuzzleIndex(nextIndex);
    setAnnouncement(
      `${activeCampaign.puzzles[nextIndex].title} loaded. Connect every START to a matching GOAL.`,
    );
  };

  const selectCampaign = (campaignId: string) => {
    const nextCampaign = campaigns.find(
      (candidate) => candidate.id === campaignId,
    );
    if (!nextCampaign || nextCampaign.id === activeCampaign.id) return;

    if (legacyImportPhase === "installed") setLegacyImportPhase("idle");
    saveCurrentDraft();
    resetSimulation();
    setTool("draw");
    setDraftReady(false);
    setTracks([]);
    setUndoStack([]);
    setKeyboardAnchor(null);
    gestureRef.current = null;
    lastBoardTapRef.current = null;
    setActiveCampaignId(nextCampaign.id);
    setActivePuzzleIndex(0);
    setAnnouncement(
      `${nextCampaign.title} opened. Choose a puzzle or continue with ${nextCampaign.puzzles[0].title}.`,
    );
  };

  const openPuzzle = (nextIndex: number) => {
    setTool("draw");
    selectPuzzle(nextIndex);
    setScreen("game");
  };

  const goHome = () => {
    resetSimulation();
    lastBoardTapRef.current = null;
    setScreen("home");
  };

  const clearNextHold = () => {
    if (nextHoldTimerRef.current !== null) {
      window.clearTimeout(nextHoldTimerRef.current);
      nextHoldTimerRef.current = null;
    }
  };

  const localDevelopmentNavigation = () =>
    isLocalDevelopmentHost(
      window.location.hostname,
      window.location.port,
    );

  const bypassLockedNext = (fromHold = false) => {
    if (!hasNextPuzzle || currentPuzzleSolved) return;
    clearNextHold();
    lastLockedNextTapRef.current = 0;
    if (fromHold) {
      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 750);
    }
    selectPuzzle(activePuzzleIndex + 1);
  };

  const startLockedNextHold = () => {
    if (
      !hasNextPuzzle ||
      currentPuzzleSolved ||
      !localDevelopmentNavigation()
    ) {
      return;
    }
    clearNextHold();
    nextHoldTimerRef.current = window.setTimeout(() => {
      nextHoldTimerRef.current = null;
      bypassLockedNext(true);
    }, DEV_NEXT_HOLD_MS);
  };

  const activateNextPuzzle = (
    event: ReactMouseEvent<HTMLButtonElement>,
  ) => {
    if (!hasNextPuzzle) return;
    if (currentPuzzleSolved) {
      selectPuzzle(activePuzzleIndex + 1);
      return;
    }

    const now = event.timeStamp;
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (
      localDevelopmentNavigation() &&
      isRapidSecondTap(lastLockedNextTapRef.current, now)
    ) {
      bypassLockedNext();
      return;
    }
    lastLockedNextTapRef.current = now;
    setAnnouncement(
      localDevelopmentNavigation()
        ? "Solve this yard to unlock Next. For development, double-tap or hold Next."
        : "Solve this yard to unlock Next.",
    );
  };

  const clearAllProgress = () => {
    try {
      clearSavedGameplayProgress(localStorage);
    } catch {
      setHomeNotice(
        "Saved progress could not be cleared because browser storage is unavailable.",
      );
      return;
    }

    resetSimulation();
    setTool("draw");
    setActiveCampaignId(STARTER_CAMPAIGN_ID);
    setActivePuzzleIndex(0);
    setDraftReady(true);
    setTracks([]);
    setUndoStack([]);
    setCompletedPuzzleKeys(new Set());
    setKeyboardAnchor(null);
    gestureRef.current = null;
    lastBoardTapRef.current = null;
    lastLockedNextTapRef.current = 0;
    clearNextHold();
    setLegacyPreviewFile(null);
    setLegacyImportError(null);
    setLegacyImportPhase("idle");
    setScreen("home");
    const clearedMessage =
      "All track progress and completions cleared. Starter puzzle 1 is ready; speed and installed legacy campaigns were kept.";
    setHomeNotice(clearedMessage);
    setAnnouncement(clearedMessage);
  };

  const pointFromPointer = (
    event: ReactPointerEvent<HTMLDivElement>,
  ): Point | null => {
    const board = boardRef.current;
    if (!board) return null;
    const bounds = board.getBoundingClientRect();
    if (
      event.clientX < bounds.left ||
      event.clientX >= bounds.right ||
      event.clientY < bounds.top ||
      event.clientY >= bounds.bottom
    ) {
      return null;
    }
    return {
      x: Math.min(
        puzzle.width - 1,
        Math.floor(
          ((event.clientX - bounds.left) / bounds.width) *
            puzzle.width,
        ),
      ),
      y: Math.min(
        puzzle.height - 1,
        Math.floor(
          ((event.clientY - bounds.top) / bounds.height) *
            puzzle.height,
        ),
      ),
    };
  };

  const startGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || gestureRef.current) return;
    if (
      event.pointerType === "mouse" &&
      event.button !== 0 &&
      event.button !== 2
    ) {
      return;
    }
    const point = pointFromPointer(event);
    if (!point) return;
    const gestureTool =
      event.pointerType === "mouse" && event.button === 2 ? "erase" : tool;

    event.preventDefault();
    const captureFailed =
      event.pointerType === "mouse" &&
      !safelySetPointerCapture(event.currentTarget, event.pointerId);
    resetSimulation();
    setKeyboardAnchor(null);

    const gesture: Gesture = {
      base: tracks,
      captureFailed,
      path: [point],
      last: point,
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      tool: gestureTool,
    };

    gestureRef.current = gesture;
  };

  const moveGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const target = pointFromPointer(event);
    if (!target) {
      gesture.last = null;
      return;
    }
    if (!gesture.last) {
      gesture.last = target;
      gesture.path =
        gesture.tool === "erase"
          ? gesture.path.some((point) => samePoint(point, target))
            ? gesture.path
            : [...gesture.path, target]
          : appendDraftPathPoint(gesture.path, target);
      return;
    }
    if (samePoint(gesture.last, target)) return;
    event.preventDefault();

    for (const to of traversedCells(gesture.last, target)) {
      gesture.path =
        gesture.tool === "erase"
          ? gesture.path.some((point) => samePoint(point, to))
            ? gesture.path
            : [...gesture.path, to]
          : appendDraftPathPoint(gesture.path, to);
    }

    gesture.last = target;
    const result =
      gesture.tool === "draw"
        ? drawDraftPath(puzzle, gesture.base, gesture.path)
        : eraseDraftCells(puzzle, gesture.base, gesture.path);
    setTracks(result.tracks);
    if (result.error) {
      setAnnouncement(result.error);
      return;
    }
  };

  const finishGesture = (
    event: ReactPointerEvent<HTMLDivElement>,
    completedNormally: boolean,
  ) => {
    const gesture = gestureRef.current;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    gestureRef.current = null;

    let result =
      gesture.tool === "draw"
        ? drawDraftPath(puzzle, gesture.base, gesture.path)
        : eraseDraftCells(puzzle, gesture.base, gesture.path);
    let singleTileAction: "rotate" | "switch" | null = null;
    const completedTap = completedNormally;

    if (gesture.path.length > 1) {
      lastBoardTapRef.current = null;
    }
    if (gesture.path.length === 1) {
      const point = gesture.path[0];
      if (gesture.tool === "erase") {
        lastBoardTapRef.current = null;
        result = eraseDraftCell(puzzle, gesture.base, point);
      } else if (completedTap) {
        const track = draftTrackAt(gesture.base, point);
        if (track && isDraftSwitch(track)) {
          if (gesture.pointerType === "mouse") {
            const key = pointKey(point);
            const previous = lastBoardTapRef.current;
            const now = event.timeStamp;
            if (
              !previous ||
              previous.action !== "switch" ||
              previous.key !== key ||
              now < previous.time ||
              now - previous.time > BOARD_DOUBLE_TAP_MS
            ) {
              lastBoardTapRef.current = {
                action: "switch",
                key,
                time: now,
              };
              setTracks(gesture.base);
              setAnnouncement(
                "Double-click the switch to change its active route.",
              );
              return;
            }
            lastBoardTapRef.current = null;
          } else {
            lastBoardTapRef.current = null;
          }
          result = cycleDraftSwitch(puzzle, gesture.base, point);
          singleTileAction = "switch";
        } else if (track && isDraftPassiveDoubleTrack(track)) {
          const key = pointKey(point);
          const previous = lastBoardTapRef.current;
          const now = event.timeStamp;
          if (
            !previous ||
            previous.action !== "rotate" ||
            previous.key !== key ||
            now < previous.time ||
            now - previous.time > BOARD_DOUBLE_TAP_MS
          ) {
            lastBoardTapRef.current = {
              action: "rotate",
              key,
              time: now,
            };
            setTracks(gesture.base);
            setAnnouncement(
              gesture.pointerType === "mouse"
                ? "Double-click the double track to rotate it."
                : "Double-tap the double track to rotate it.",
            );
            return;
          }
          lastBoardTapRef.current = null;
          result = rotateDraftPassiveDoubleTrack(
            puzzle,
            gesture.base,
            point,
          );
          if (!result.changed) {
            setTracks(result.tracks);
            setAnnouncement(
              "A straight crossing looks the same after a quarter-turn.",
            );
            return;
          }
          singleTileAction = "rotate";
        } else {
          lastBoardTapRef.current = null;
          if (track) {
            setTracks(gesture.base);
            return;
          }
        }
      } else {
        // A canceled touch or lost capture may preserve partial drawing, but
        // it must never arm a later tap as the second half of a double-tap.
        lastBoardTapRef.current = null;
      }
    }

    setTracks(result.tracks);
    if (result.changed) {
      setUndoStack((history) => [
        ...history.slice(-(MAX_UNDO_STEPS - 1)),
        normalizeDraftTracks(puzzle, gesture.base),
      ]);
      setAnnouncement(
        singleTileAction === "rotate"
          ? `Double track rotated. ${describeDraftTrack(
              draftTrackAt(
                result.tracks,
                gesture.path[0],
              ) as DraftTrackCell,
            )}`
          : singleTileAction === "switch"
            ? `Switch changed. ${describeDraftTrack(
                draftTrackAt(result.tracks, gesture.path[0]) as DraftTrackCell,
              )}`
            : gesture.tool === "draw"
              ? `Track drawn. ${draftTrackCount(result.tracks)} tiles used.`
              : "Track erased.",
      );
    }
    if (result.error) {
      setAnnouncement(
        `${result.error} The valid part of the track was kept.`,
      );
    }
  };

  const finishUncapturedMouseGesture = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    const gesture = gestureRef.current;
    if (
      gesture?.captureFailed &&
      event.pointerType === "mouse" &&
      event.pointerId === gesture.pointerId
    ) {
      finishGesture(event, false);
    }
  };

  const applyKeyboardConnection = (
    from: Point,
    to: Point,
    keyboardTool: Tool,
  ) => {
    if (keyboardTool === "erase") {
      const result = samePoint(from, to)
        ? eraseDraftCell(puzzle, tracks, from)
        : eraseDraftPath(puzzle, tracks, [from, to]);
      applyTracks(result.tracks, "Track erased with the keyboard.");
      return;
    }

    const result = drawDraftPath(puzzle, tracks, [from, to]);
    applyTracks(
      result.tracks,
      result.error ?? "Track drawn with the keyboard.",
    );
  };

  const activateCell = (point: Point) => {
    if (fixedPieceAt(puzzle, point)?.kind === "rock") {
      setKeyboardAnchor(null);
      setAnnouncement("Tracks cannot be placed on a rock.");
      return;
    }
    const track = draftTrackAt(tracks, point);
    if (!keyboardAnchor && tool === "draw" && track && isDraftSwitch(track)) {
      const result = cycleDraftSwitch(puzzle, tracks, point);
      applyTracks(
        result.tracks,
        `Switch changed. ${describeDraftTrack(
          draftTrackAt(result.tracks, point) as DraftTrackCell,
        )}`,
      );
      return;
    }
    if (
      !keyboardAnchor &&
      tool === "draw" &&
      track &&
      isDraftPassiveDoubleTrack(track)
    ) {
      const result = rotateDraftPassiveDoubleTrack(puzzle, tracks, point);
      if (!result.changed) {
        setAnnouncement(
          "A straight crossing looks the same after a quarter-turn.",
        );
        return;
      }
      applyTracks(
        result.tracks,
        `Double track rotated. ${describeDraftTrack(
          draftTrackAt(result.tracks, point) as DraftTrackCell,
        )}`,
      );
      return;
    }
    if (!keyboardAnchor) {
      setKeyboardAnchor(point);
      setAnnouncement(
        `Column ${point.x + 1}, row ${point.y + 1} selected. Choose an adjacent tile.`,
      );
      return;
    }
    if (samePoint(keyboardAnchor, point) && tool === "erase") {
      applyKeyboardConnection(point, point, "erase");
      setKeyboardAnchor(null);
      return;
    }
    if (areAdjacent(keyboardAnchor, point)) {
      applyKeyboardConnection(keyboardAnchor, point, tool);
      setKeyboardAnchor(null);
    } else {
      setKeyboardAnchor(point);
      setAnnouncement("Choose a tile directly beside the selected tile.");
    }
  };

  const handleCellKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    point: Point,
  ) => {
    const moves: Partial<Record<string, Point>> = {
      ArrowUp: { x: point.x, y: point.y - 1 },
      ArrowRight: { x: point.x + 1, y: point.y },
      ArrowDown: { x: point.x, y: point.y + 1 },
      ArrowLeft: { x: point.x - 1, y: point.y },
    };
    const next = moves[event.key];

    if (next) {
      event.preventDefault();
      if (
        next.x < 0 ||
        next.x >= puzzle.width ||
        next.y < 0 ||
        next.y >= puzzle.height
      ) {
        return;
      }
      if (event.shiftKey || event.altKey) {
        applyKeyboardConnection(
          point,
          next,
          event.altKey ? "erase" : "draw",
        );
      }
      const nextCell = cellRefs.current[next.y * puzzle.width + next.x];
      if (nextCell?.isConnected) {
        try {
          nextCell.focus();
        } catch {
          // Some mobile WebKit focus transitions can fail during input cleanup.
        }
      }
      return;
    }

    if (event.key === "Escape") {
      setKeyboardAnchor(null);
      setAnnouncement("Keyboard selection cancelled.");
      return;
    }

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      activateCell(point);
      return;
    }

    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      const result = eraseDraftCell(puzzle, tracks, point);
      applyTracks(result.tracks, "Track tile erased with the keyboard.");
    }
  };

  const run = async () => {
    if (runState === "paused") {
      setRunState("running");
      setAnnouncement("Yard resumed.");
      return;
    }
    if (runState === "running" || runState === "loading") return;

    const requestId = runRequestRef.current + 1;
    runRequestRef.current = requestId;
    const { solution, incompleteCells } = draftTracksToSolution(
      puzzle,
      tracks,
    );
    if (incompleteCells.length > 0) {
      setAnnouncement(
        "Connect every loose track end to matching track or a marked station port.",
      );
      return;
    }
    const trackSnapshot = solution.tracks;
    setRunState("loading");
    completedJourneyIdsRef.current = new Set();
    setGoalArrivals(new Map());
    setLiveSwitches(new Map());
    setLiveTrainColors(new Map());
    setAnnouncement("Checking the route…");
    const engine = engineRef.current ?? (await loadEngine());
    engineRef.current = engine;
    setEngineKind(engine.kind);
    const nextPlan = await engine.run(puzzle, trackSnapshot);
    if (runRequestRef.current !== requestId) return;
    setPlan(nextPlan);
    setEngineKind(nextPlan.engineKind);
    if (nextPlan.journeys.length === 0) {
      if (nextPlan.status === "solved") {
        markPuzzleComplete(puzzle);
      }
      setRunState(
        nextPlan.status === "solved"
          ? "won"
          : nextPlan.status === "invalid"
            ? "unavailable"
            : "crashed",
      );
      setAnnouncement(nextPlan.message);
      return;
    }
    setRunState("running");
    setAnnouncement(
      `${nextPlan.journeys.length === 1 ? "Train" : "Trains"} departing.`,
    );
  };

  const pause = () => {
    if (runState !== "running") return;
    setRunState("paused");
    setAnnouncement("Yard paused.");
  };

  const adjustSpeed = (event: ChangeEvent<HTMLInputElement>) => {
    const requestedSpeed = Number(event.currentTarget.value);
    if (!Number.isFinite(requestedSpeed)) return;
    const nextSpeed = Math.min(
      MAX_SPEED,
      Math.max(MIN_SPEED, requestedSpeed),
    );

    setSpeed(nextSpeed);
    speedNoticeSerialRef.current += 1;
    setSpeedNotice({
      serial: speedNoticeSerialRef.current,
      value: nextSpeed,
    });
    if (speedNoticeTimerRef.current !== null) {
      window.clearTimeout(speedNoticeTimerRef.current);
    }
    speedNoticeTimerRef.current = window.setTimeout(() => {
      speedNoticeTimerRef.current = null;
      setSpeedNotice(null);
    }, 900);
  };

  const exportSolution = () => {
    const { solution, incompleteCells } = draftTracksToSolution(
      puzzle,
      tracks,
    );
    if (incompleteCells.length > 0) {
      setAnnouncement(
        "Finish every loose track end before exporting the solution.",
      );
      return;
    }

    const blob = new Blob([`${JSON.stringify(solution, null, 2)}\n`], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${puzzle.id.split(":").at(-1) ?? "puzzle"}.track.json`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    setAnnouncement("Track JSON exported.");
  };

  const importSolution = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const imported = solutionToDraftTracks(
        puzzle,
        JSON.parse(await file.text()),
      );
      applyTracks(imported, `Imported ${file.name}.`);
    } catch (error) {
      setAnnouncement(
        error instanceof Error ? error.message : "That solution could not be read.",
      );
    }
  };

  useEffect(() => {
    const revealImport = () => {
      const panel = legacyImportRef.current;
      if (!panel || window.location.hash !== "#import") return;
      panel.open = true;
      panel.scrollIntoView({ block: "start" });
    };
    revealImport();
    window.addEventListener("hashchange", revealImport);
    return () => window.removeEventListener("hashchange", revealImport);
  }, [screen]);

  useEffect(() => {
    if (legacyImportPhase !== "installed") return;
    legacyImportRef.current?.closest(".level-library")?.scrollIntoView({ block: "start" });
  }, [legacyImportPhase]);

  const legacyBusy =
    legacyImportPhase === "previewing" || legacyImportPhase === "installing";

  const previewLegacyFile = async (file: File) => {
    if (legacyBusy) return;
    const requestId = legacyPreviewRequestRef.current + 1;
    legacyPreviewRequestRef.current = requestId;
    setLegacyPreviewFile(null);
    setLegacyImportError(null);
    setLegacyImportPhase("previewing");

    try {
      if (file.size > LEGACY_INVENTORY_BYTE_LIMIT) {
        throw new Error(
          `That file is larger than the ${formatFileSize(LEGACY_INVENTORY_BYTE_LIMIT)} safety limit.`,
        );
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const preview = await previewLegacyInventory(
        bytes,
        async (parsedMap, context) =>
          (await importLegacyPuzzleMap(context.id, parsedMap)).puzzle.pieces,
      );
      if (legacyPreviewRequestRef.current !== requestId) return;
      setLegacyPreviewFile({
        fileName: file.name,
        fileSize: file.size,
        preview,
      });
      setLegacyImportPhase("ready");
      setAnnouncement(
        `${file.name} passed local validation. Review the preview before installing it in this browser.`,
      );
    } catch (error) {
      if (legacyPreviewRequestRef.current !== requestId) return;
      const message =
        error instanceof Error
          ? error.message
          : "That local legacy inventory could not be previewed.";
      setLegacyImportError(message);
      setLegacyImportPhase("error");
      setAnnouncement(message);
    }
  };

  const installLegacyPack = async () => {
    const repository = legacyRepositoryRef.current;
    if (!legacyPreviewFile || !repository) {
      const message = repository
        ? "Preview a legacy inventory before installing it."
        : "Browser-local campaign storage is unavailable.";
      setLegacyImportError(message);
      setLegacyImportPhase("error");
      return;
    }

    setLegacyImportError(null);
    setLegacyImportPhase("installing");
    try {
      const nextInstalled = await repository.install(
        legacyPreviewFile.preview,
      );
      saveCurrentDraft();
      if (activeCampaign.id !== STARTER_CAMPAIGN_ID) {
        resetSimulation();
        setDraftReady(false);
        setTracks([]);
        setUndoStack([]);
        setKeyboardAnchor(null);
        gestureRef.current = null;
        setActiveCampaignId(STARTER_CAMPAIGN_ID);
        setActivePuzzleIndex(0);
      }
      setInstalledLegacyPack(nextInstalled);
      setCampaigns(campaignsFromInstalledPack(nextInstalled));
      setLegacyPreviewFile(null);
      setLegacyImportPhase("installed");
      if (legacyImportRef.current) legacyImportRef.current.open = false;
      setAnnouncement("Regular, Express and Bonus are ready in this browser.");
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "The local legacy campaigns could not be installed.";
      setLegacyImportError(message);
      setLegacyImportPhase("error");
      setAnnouncement(message);
    }
  };

  const install = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    setInstallPrompt(null);
    setAnnouncement(
      choice.outcome === "accepted"
        ? "OpenTrainyard installation accepted."
        : "Installation dismissed; you can keep playing in the browser.",
    );
  };

  const statusText = (() => {
    if (runState === "loading") return "Checking the route…";
    if (runState === "running" && plan) {
      return `${plan.journeys.length === 1 ? "Train" : `${plan.journeys.length} trains`} en route`;
    }
    if (runState === "paused") return "Yard paused";
    if (runState === "won") return `Delivered! ${puzzle.title} complete.`;
    if (runState === "unavailable") {
      return `Engine unavailable · ${plan?.message ?? announcement}`;
    }
    if (runState === "crashed") return `Run ended · ${plan?.message ?? announcement}`;
    return announcement;
  })();

  const engineLabel =
    engineKind === "wasm"
      ? "WASM core"
      : engineKind === "typescript"
        ? "Preview core"
        : "Loading core";

  const trainStyle = (journey: TrainJourney): TrainStyle => {
    const start = journey.path[0] ?? outlets[0] ?? { x: 0, y: 0 };
    const outlet =
      outlets.find((candidate) => samePoint(candidate, start)) ?? outlets[0];
    const displayColor = liveTrainColors.get(journey.id) ?? journey.color;
    return {
      ...colorStyle(displayColor),
      "--train-left": `${((start.x + 0.5) / puzzle.width) * 100}%`,
      "--train-top": `${((start.y + 0.5) / puzzle.height) * 100}%`,
      "--train-angle": `${
        SIDE_ANGLES[
          journey.startDirection ?? outlet?.direction ?? "right"
        ]
      }deg`,
    };
  };

  const renderPuzzle = (candidate: Puzzle, index: number) => {
    const candidateOutlets = getOutlets(candidate);
    const candidateGoals = getGoals(candidate);
    const candidateTrainCount = candidateOutlets.reduce(
      (total, outlet) => total + outlet.queue.length,
      0,
    );
    const candidateRockCount = candidate.pieces.filter(
      (piece) => piece.kind === "rock",
    ).length;
    const colors = [
      ...new Set(
        [
          ...candidateOutlets.flatMap((outlet) => outlet.queue),
          ...candidate.pieces.flatMap((piece) =>
            piece.kind === "painter" ? [piece.color] : [],
          ),
        ],
      ),
    ];

    return (
      <li key={candidate.id}>
        <button
          type="button"
          className={`level-button${index === activePuzzleIndex ? " current" : ""}`}
          aria-label={`Puzzle ${index + 1}: ${candidate.title}, ${candidate.difficulty ?? "unrated"}, ${candidateTrainCount} ${candidateTrainCount === 1 ? "train" : "trains"}, ${candidateGoals.length} ${candidateGoals.length === 1 ? "goal" : "goals"}${candidateRockCount ? `, ${candidateRockCount} ${candidateRockCount === 1 ? "rock obstacle" : "rock obstacles"}` : ""}`}
          onClick={() => openPuzzle(index)}
        >
          <span className="level-number">
            {String(index + 1).padStart(2, "0")}
          </span>
          <span className="level-copy">
            <span className="level-title-row">
              <strong>{candidate.title}</strong>
              {index === activePuzzleIndex && <em>Current</em>}
            </span>
            <small>
              {candidate.difficulty ?? "unrated"} · {candidateTrainCount}{" "}
              {candidateTrainCount === 1 ? "train" : "trains"} ·{" "}
              {candidateGoals.length}{" "}
              {candidateGoals.length === 1 ? "goal" : "goals"}
              {candidateRockCount > 0
                ? ` · ${candidateRockCount} ${candidateRockCount === 1 ? "rock" : "rocks"}`
                : ""}
            </small>
          </span>
          <span className="level-colors" aria-hidden="true">
            {colors.map((color) => (
              <span
                key={color}
                className="level-color"
                style={colorStyle(color)}
              />
            ))}
          </span>
        </button>
      </li>
    );
  };

  if (screen === "home") {
    const starterChapterGroups = groupStarterCampaignPuzzles(
      activeCampaign.puzzles,
    );
    const showStarterChapters =
      activeCampaign.id === STARTER_CAMPAIGN_ID &&
      starterChapterGroups.length > 0 &&
      starterChapterGroups.every((group) => group.tag !== null);

    return (
      <div className="app-shell home-shell">
        <a className="skip-link" href="#level-list">
          Skip to puzzles
        </a>

        <main className="home-screen">
          <section className="home-hero" aria-labelledby="home-title">
            <div className="home-topline">
              <span className="home-edition">Clean-room web edition</span>
              <div
                className="header-meta"
                aria-label={`${online ? "Online" : "Offline"}; ${engineLabel}`}
              >
                <span
                  className={`network-dot ${online ? "online" : "offline"}`}
                  aria-hidden="true"
                />
                <span>{online ? "Online" : "Offline"}</span>
                <span aria-hidden="true">·</span>
                <span>{engineLabel}</span>
              </div>
            </div>

            <div className="home-brand">
              <span className="brand-mark home-brand-mark" aria-hidden="true">
                <span className="brand-route" />
                <span className="brand-stop brand-stop-a" />
                <span className="brand-stop brand-stop-b" />
              </span>
              <div>
                <p>Open railway puzzles</p>
                <h1 id="home-title">OpenTrainyard</h1>
              </div>
            </div>

            <p className="home-intro">
              Build the route, dispatch every train, and bring each color home.
            </p>

            <button
              type="button"
              className="continue-button"
              onClick={() => openPuzzle(activePuzzleIndex)}
            >
              <span>
                <small>
                  Continue current yard · {activeCampaign.label}
                  {tileCount > 0 ? ` · ${tileCount} track tiles` : ""}
                </small>
                <strong>{puzzle.title}</strong>
              </span>
              <span aria-hidden="true">▶</span>
            </button>
            <p className="home-credits">
              An independent project inspired by Matt Rix’s Trainyard.{" "}
              <a href="./NOTICE.txt">Credits and licenses</a>
            </p>
          </section>

          <section className="level-library" aria-labelledby="level-list-title">
            <div className="level-library-heading">
              <div>
                <p className="section-label">{activeCampaign.title}</p>
                <h2 id="level-list-title">Choose a puzzle</h2>
              </div>
              <span>{activeCampaign.puzzles.length} yards</span>
            </div>

            {installedLegacyPack && (
              <div className="campaign-tabs" role="tablist" aria-label="Puzzle campaigns">
                {campaigns.map((campaign) => (
                  <button
                    key={campaign.id}
                    type="button"
                    role="tab"
                    aria-selected={activeCampaign.id === campaign.id}
                    aria-controls="level-list"
                    onClick={() => selectCampaign(campaign.id)}
                  >
                    {campaign.label}
                    {campaign.localOnly && <small>{campaign.puzzles.length}</small>}
                  </button>
                ))}
              </div>
            )}

            <details
              className="legacy-import-card"
              id="import"
              ref={legacyImportRef}
              onToggle={(event) => {
                if (!event.currentTarget.open && window.location.hash === "#import") {
                  window.history.replaceState(
                    window.history.state, "", window.location.pathname + window.location.search,
                  );
                }
              }}
            >
              <summary>
                <span>
                  {installedLegacyPack
                    ? "Original Trainyard puzzles"
                    : "Import original Trainyard puzzles"}
                </span>
                <small>
                  {installedLegacyPack
                    ? `${installedLegacyPack.counts.puzzles} installed`
                    : LEGACY_INVENTORY_ROW_COUNT}
                </small>
              </summary>
              <div className="legacy-import-actions">
                <p>
                  Add Regular, Express and Bonus to this browser. Use a file
                  you have permission to use.
                </p>
                <ol className="legacy-steps">
                  <li>
                    <a
                      href="https://github.com/micoloth/OpenTrainyard/blob/main/assets/all_puzzles_clean_ordered.json"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open the puzzle file on GitHub <span aria-hidden="true">↗</span>
                    </a>{" "}
                    and choose <strong>Download raw file</strong> or{" "}
                    <strong>Copy raw file</strong>.
                  </li>
                  <li>
                    Return here to preview the JSON, then choose{" "}
                    <strong>Install on this browser</strong>.
                  </li>
                </ol>
                <button
                  type="button"
                  className="legacy-file-button"
                  disabled={legacyBusy}
                  onClick={() => legacyFileInputRef.current?.click()}
                  onDragOver={(event) => {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "copy";
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const files = event.dataTransfer.files;
                    if (files.length === 1) {
                      void previewLegacyFile(files[0]);
                    } else {
                      setLegacyPreviewFile(null);
                      setLegacyImportPhase("error");
                      setLegacyImportError("Drop one JSON file at a time.");
                    }
                  }}
                >
                  Choose a JSON file or drop it here
                  <small>all_puzzles_clean_ordered.json</small>
                </button>
                <input
                  ref={legacyFileInputRef}
                  type="file"
                  hidden
                  accept="application/json,.json"
                  aria-label="Choose puzzle inventory"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void previewLegacyFile(file);
                  }}
                />
                <details className="legacy-paste">
                  <summary>Paste JSON instead</summary>
                  <textarea
                    ref={legacyPasteRef}
                    aria-label="Puzzle JSON"
                    placeholder="Paste the raw file contents here"
                    rows={3}
                    spellCheck={false}
                    autoComplete="off"
                    disabled={legacyBusy}
                  />
                  <button
                    type="button"
                    className="legacy-file-button"
                    disabled={legacyBusy}
                    onClick={(event) => {
                      const field = legacyPasteRef.current;
                      if (!field) return;
                      const file = new File([field.value], "Pasted puzzles.json");
                      field.value = "";
                      event.currentTarget.closest("details")?.removeAttribute("open");
                      void previewLegacyFile(file);
                    }}
                  >
                    Preview pasted JSON
                  </button>
                </details>
                <p className="legacy-safety-note">
                  Nothing is uploaded. Linked images are never fetched.
                  Redistribution rights are not verified.
                </p>
                {legacyStorageError && (
                  <p className="legacy-storage-warning" role="status">
                    {legacyStorageError}
                  </p>
                )}
                {legacyImportError && (
                  <p className="legacy-import-error" role="alert">
                    {legacyImportError}
                  </p>
                )}
                {legacyImportPhase === "previewing" && (
                  <p className="legacy-import-status" role="status">
                    Checking {LEGACY_INVENTORY_ROW_COUNT} puzzles locally…
                  </p>
                )}
                {legacyPreviewFile && (
                  <div className="legacy-preview" aria-label="Legacy pack preview">
                    <div className="legacy-preview-heading" role="status">
                      <div>
                        <small>{legacyPreviewFile.preview.counts.puzzles} puzzles ready</small>
                        <strong>{legacyPreviewFile.fileName}</strong>
                      </div>
                      <span>{formatFileSize(legacyPreviewFile.fileSize)}</span>
                    </div>
                    <p className="legacy-counts">
                      {LEGACY_COLLECTION_ORDER.map((category) =>
                        `${legacyPreviewFile.preview.counts.byCategory[category]} ${category.replace(/ puzzles$/, "")}`,
                      ).join(" · ")}
                    </p>
                    <button
                      type="button"
                      className="legacy-install-button"
                      onClick={installLegacyPack}
                      disabled={!legacyRepositoryAvailable || legacyBusy}
                    >
                      {legacyImportPhase === "installing"
                        ? "Installing locally…"
                        : "Install on this browser"}
                    </button>
                    <details className="legacy-file-details">
                      <summary>Validation details</summary>
                      <dl className="legacy-preview-facts">
                        <div>
                          <dt>SHA-256</dt>
                          <dd>{legacyPreviewFile.preview.pack.sourceSha256}</dd>
                        </div>
                        <div>
                          <dt>Rows</dt>
                          <dd>{legacyPreviewFile.preview.counts.rows}</dd>
                        </div>
                        <div>
                          <dt>Puzzles</dt>
                          <dd>{legacyPreviewFile.preview.counts.puzzles}</dd>
                        </div>
                        <div>
                          <dt>Campaigns</dt>
                          <dd>{legacyPreviewFile.preview.counts.collections}</dd>
                        </div>
                        {LEGACY_COLLECTION_ORDER.map((category) => (
                          <div key={category}>
                            <dt>{category.replace(/ puzzles$/, "")}</dt>
                            <dd>
                              {
                                legacyPreviewFile.preview.counts.byCategory[
                                  category
                                ]
                              }
                            </dd>
                          </div>
                        ))}
                        <div>
                          <dt>Rights</dt>
                          <dd>Unknown · NOASSERTION</dd>
                        </div>
                      </dl>
                      <ul className="legacy-preview-warnings">
                        {legacyPreviewFile.preview.warnings.map((warning) => (
                          <li key={warning}>{warning}</li>
                        ))}
                      </ul>
                    </details>
                  </div>
                )}
              </div>
            </details>
            {legacyImportPhase === "installed" && (
              <p className="legacy-installed-note" role="status">
                Installed in this browser. Choose Regular, Express or Bonus above.
              </p>
            )}

            {showStarterChapters ? (
              <ol
                id="level-list"
                className="level-list chaptered-level-list"
              >
                {starterChapterGroups.map((group) => {
                  const headingId = `starter-chapter-${group.chapterNumber}-heading`;
                  return (
                    <li
                      key={group.tag ?? group.startIndex}
                      className="level-chapter"
                      aria-labelledby={headingId}
                    >
                      <div className="level-chapter-heading">
                        <h3 id={headingId}>
                          <span>Chapter {group.chapterNumber}</span>
                          {group.label}
                        </h3>
                        <small>
                          {group.puzzles.length}{" "}
                          {group.puzzles.length === 1 ? "yard" : "yards"}
                        </small>
                      </div>
                      <ol
                        className="level-chapter-list"
                        start={group.startIndex + 1}
                      >
                        {group.puzzles.map((candidate, offset) =>
                          renderPuzzle(candidate, group.startIndex + offset),
                        )}
                      </ol>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <ol
                id="level-list"
                className={`level-list${activeCampaign.localOnly ? " legacy-level-list" : ""}`}
              >
                {activeCampaign.puzzles.map(renderPuzzle)}
              </ol>
            )}
          </section>

          <section
            className="home-utility"
            aria-label="Offline play and progress"
          >
            <div className="offline-head">
              <span
                className={`offline-icon ${offlineReady ? "ready" : ""}`}
                aria-hidden="true"
              >
                ↓
              </span>
              <div>
                <p className="section-label">Pocket yard</p>
                <h2>
                  {installed
                    ? "Installed"
                    : offlineReady
                      ? "Offline ready"
                      : "Preparing offline play"}
                </h2>
              </div>
            </div>
            <p>
              Your tracks stay on this device, and the starter yard can reopen
              without a connection after its first visit.
            </p>
            {installPrompt ? (
              <button
                type="button"
                className="install-button"
                onClick={install}
              >
                Install OpenTrainyard
              </button>
            ) : (
              <p className="install-help">
                Install from your browser menu using “Add to Home Screen.”
              </p>
            )}
            <ClearProgressControl
              notice={homeNotice}
              onConfirm={clearAllProgress}
              ready={sessionReady}
            />
          </section>
        </main>

        <footer className="site-footer home-footer">
          <span>OpenTrainyard</span>
          <span aria-hidden="true">·</span>
          <span>{puzzle.ruleset}</span>
          <span aria-hidden="true">·</span>
          <span>Local-first preview</span>
        </footer>
      </div>
    );
  }

  return (
    <div className="app-shell game-shell">
      <a className="skip-link" href="#puzzle-board">
        Skip to puzzle
      </a>

      <main className="main-content">
        <div className="game-layout">
          <section className="board-card" aria-labelledby="puzzle-title">
            <div className="puzzle-chrome">
              <div className="game-home-cluster">
                <button
                  type="button"
                  className="game-home-button"
                  onClick={goHome}
                >
                  <span aria-hidden="true">‹</span>
                  Home
                </button>
                <span
                  className="game-app-status"
                  aria-label={`${online ? "Online" : "Offline"}; ${engineLabel}`}
                  title={`${online ? "Online" : "Offline"} · ${engineLabel}`}
                >
                  <span
                    className={`network-dot ${online ? "online" : "offline"}`}
                    aria-hidden="true"
                  />
                </span>
              </div>

              <div className="puzzle-chrome-title">
                <p>
                  <span className="collection-name">
                    {activeCampaign.title} ·{" "}
                  </span>
                  Puzzle {activePuzzleIndex + 1} of{" "}
                  {activeCampaign.puzzles.length}
                </p>
                <h1 id="puzzle-title">{puzzle.title}</h1>
              </div>

              <nav className="puzzle-stepper" aria-label="Puzzle navigation">
                <button
                  type="button"
                  aria-label="Previous puzzle"
                  title={
                    activePuzzleIndex === 0
                      ? "No previous puzzle"
                      : `Previous: ${activeCampaign.puzzles[activePuzzleIndex - 1].title}`
                  }
                  disabled={activePuzzleIndex === 0}
                  onClick={() => selectPuzzle(activePuzzleIndex - 1)}
                >
                  <span className="step-label-full">Previous</span>
                  <span className="step-label-short" aria-hidden="true">
                    Prev
                  </span>
                </button>
                <button
                  type="button"
                  className={`next-puzzle-button${currentPuzzleSolved && hasNextPuzzle ? " unlocked" : hasNextPuzzle ? " locked" : ""}`}
                  aria-label="Next puzzle"
                  aria-disabled={hasNextPuzzle && !currentPuzzleSolved}
                  title={
                    !hasNextPuzzle
                      ? "No next puzzle"
                      : !currentPuzzleSolved
                        ? "Complete this puzzle to unlock Next"
                      : `Next: ${activeCampaign.puzzles[activePuzzleIndex + 1].title}`
                  }
                  disabled={!hasNextPuzzle}
                  onPointerDown={startLockedNextHold}
                  onPointerUp={clearNextHold}
                  onPointerCancel={clearNextHold}
                  onPointerLeave={clearNextHold}
                  onContextMenu={(event) => {
                    if (!currentPuzzleSolved && localDevelopmentNavigation()) {
                      event.preventDefault();
                    }
                  }}
                  onClick={activateNextPuzzle}
                >
                  Next
                </button>
              </nav>
            </div>

            <div
              id="puzzle-board"
              ref={boardRef}
              className={`puzzle-board ${tool}-mode ${runState}`}
              role="group"
              aria-label={`Seven by seven ${puzzle.title} track board`}
              aria-describedby="board-keyboard-help"
              onPointerDown={startGesture}
              onPointerMove={moveGesture}
              onPointerUp={(event) => finishGesture(event, true)}
              onPointerCancel={(event) => finishGesture(event, false)}
              onLostPointerCapture={(event) =>
                finishGesture(event, false)
              }
              onPointerLeave={finishUncapturedMouseGesture}
              onContextMenu={(event) => event.preventDefault()}
            >
              {boardPoints.map((point, index) => {
                const track = draftTrackAt(tracks, point);
                const fixedPiece = fixedPieceAt(puzzle, point);
                const isOutlet = fixedPiece?.kind === "outlet";
                const isGoal = fixedPiece?.kind === "goal";
                const isRock = fixedPiece?.kind === "rock";
                const isPainter = fixedPiece?.kind === "painter";
                const isSplitter = fixedPiece?.kind === "splitter";
                const arrivals =
                  fixedPiece?.kind === "goal"
                    ? (goalArrivals.get(pointKey(fixedPiece)) ?? [])
                    : [];
                const goalState =
                  fixedPiece?.kind === "goal"
                    ? goalProgress(fixedPiece.required, arrivals)
                    : null;
                const selected =
                  keyboardAnchor && samePoint(keyboardAnchor, point);
                const switchActive = liveSwitches.get(pointKey(point));

                return (
                  <button
                    key={pointKey(point)}
                    ref={(element) => {
                      cellRefs.current[index] = element;
                    }}
                    type="button"
                    className={`board-cell${track && isDraftSwitch(track) ? " switch-cell" : ""}${isOutlet ? " outlet-cell" : ""}${isGoal ? " goal-cell" : ""}${isRock ? " rock-cell" : ""}${isPainter ? " painter-cell" : ""}${isSplitter ? " splitter-cell" : ""}${selected ? " keyboard-selected" : ""}`}
                    aria-label={cellLabel(puzzle, point, tracks, arrivals)}
                    aria-keyshortcuts={
                      tool === "draw" &&
                      track &&
                      isDraftPassiveDoubleTrack(track) &&
                      !isDraftCrossing(track)
                        ? "Enter Space"
                        : undefined
                    }
                    aria-pressed={Boolean(selected)}
                    tabIndex={index === 0 ? 0 : -1}
                    onKeyDown={(event) => handleCellKeyDown(event, point)}
                    onClick={(event) => {
                      if (event.detail === 0) activateCell(point);
                    }}
                  >
                    <span className="cell-coordinate" aria-hidden="true">
                      {point.x + 1},{point.y + 1}
                    </span>
                    {track && (
                      <TrackGlyph
                        track={track}
                        activeSegment={switchActive}
                      />
                    )}
                    {fixedPiece?.kind === "outlet" && (
                      <span
                        className={`fixed-piece outlet-piece has-port-${fixedPiece.direction}${fixedPiece.queue.length > 1 ? " multi-station" : ""}`}
                        style={colorStyle(fixedPiece.queue[0])}
                        aria-hidden="true"
                      >
                        <span className="piece-label">START</span>
                        <span className="start-disc" />
                        <span className="station-colors">
                          {fixedPiece.queue.map((color, colorIndex) => (
                            <span
                              key={`${color}-${colorIndex}`}
                              className="station-color"
                              style={colorStyle(color)}
                            />
                          ))}
                        </span>
                        <span
                          className={`piece-port piece-port-${fixedPiece.direction}`}
                        >
                          {OUTWARD_ARROWS[fixedPiece.direction]}
                        </span>
                      </span>
                    )}
                    {fixedPiece?.kind === "goal" && (
                      <span
                        className={`fixed-piece goal-piece ${arrivals.length >=
                        fixedPiece.required.length && goalState?.complete
                          ? "delivered"
                          : ""}${fixedPiece.required.length > 1
                          ? " multi-station"
                          : ""} ${fixedPiece.acceptedSides
                          .map((side) => `has-port-${side}`)
                          .join(" ")}`}
                        style={colorStyle(fixedPiece.required[0])}
                        aria-hidden="true"
                      >
                        <span className="piece-label">GOAL</span>
                        <span className="goal-ring">
                          <span
                            className={`goal-core${goalState?.received[0] ? " received" : ""}`}
                          />
                        </span>
                        <span className="station-colors">
                          {fixedPiece.required.map((color, colorIndex) => {
                            const received =
                              goalState?.received[colorIndex] ?? false;
                            return (
                              <span
                                key={`${color}-${colorIndex}`}
                                className={`station-color${received ? " received" : ""}`}
                                style={colorStyle(color)}
                              />
                            );
                          })}
                        </span>
                        {fixedPiece.acceptedSides.map((side) => (
                          <span
                            key={side}
                            className={`piece-port piece-port-${side}`}
                          >
                            {INWARD_ARROWS[side]}
                          </span>
                        ))}
                      </span>
                    )}
                    {fixedPiece?.kind === "rock" && (
                      <span className="fixed-piece rock-piece" aria-hidden="true">
                        <span className="rock-shape rock-shape-back" />
                        <span className="rock-shape rock-shape-front" />
                      </span>
                    )}
                    {(fixedPiece?.kind === "painter" ||
                      fixedPiece?.kind === "splitter") && (
                      <FixedFeatureGlyph
                        piece={fixedPiece}
                        style={
                          fixedPiece.kind === "painter"
                            ? colorStyle(fixedPiece.color)
                            : undefined
                        }
                      />
                    )}
                  </button>
                );
              })}

              {goals
                .filter((candidate) =>
                  (goalArrivals.get(pointKey(candidate))?.length ?? 0) > 0,
                )
                .map((candidate) => {
                  const arrivals =
                    goalArrivals.get(pointKey(candidate)) ?? [];
                  const latestColor =
                    arrivals.at(-1) ?? candidate.required[0];
                  return (
                    <span
                      key={`celebration-${pointKey(candidate)}-${arrivals.length}`}
                      className="goal-celebration"
                      style={
                        {
                          ...colorStyle(latestColor),
                          left: `${((candidate.x + 0.5) / puzzle.width) * 100}%`,
                          top: `${((candidate.y + 0.5) / puzzle.height) * 100}%`,
                        } as CSSProperties
                      }
                      aria-hidden="true"
                    />
                  );
                })}

              {plan?.mergeCues.map((cue, index) => {
                const key = mergeCueKey(cue, index);
                return (
                  <span
                    key={key}
                    ref={(element) => {
                      if (element) {
                        mergeCueRefs.current.set(key, element);
                      } else {
                        mergeCueRefs.current.delete(key);
                      }
                    }}
                    className="merge-cue"
                    style={
                      {
                        ...colorStyle(cue.color),
                        left: `${((cue.x + 0.5) / puzzle.width) * 100}%`,
                        top: `${((cue.y + 0.5) / puzzle.height) * 100}%`,
                      } as CSSProperties
                    }
                    title={`${cue.trainCount} trains combined into ${cue.color}`}
                    aria-hidden="true"
                  >
                    <span>✦</span>
                  </span>
                );
              })}

              {plan?.journeys.map((journey) => (
                <span
                  key={journey.id}
                  ref={(element) => {
                    if (element) {
                      trainMarkerRefs.current.set(journey.id, element);
                    } else {
                      trainMarkerRefs.current.delete(journey.id);
                    }
                  }}
                  className={`train-marker ${runState}`}
                  style={trainStyle(journey)}
                  aria-hidden="true"
                >
                  <span className="train-engine">
                    <span className="train-cab" />
                  </span>
                </span>
              ))}
            </div>

            <p id="board-keyboard-help" className="sr-only">
              Use arrow keys to move between cells. Hold Shift and press an
              arrow to draw with the active tool. Hold Alt or Option and press
              an arrow to erase. Or press Space on two adjacent cells. Press
              Enter on a switch to change its active route. Press Delete or
              Backspace to erase the focused track tile. Press Command Z or
              Control Z to undo the last track edit.
            </p>

            <div className="game-controls" aria-label="Yard controls">
              <div className="tool-switch" role="group" aria-label="Track tool">
                <button
                  type="button"
                  className={tool === "draw" ? "active" : ""}
                  aria-pressed={tool === "draw"}
                  onClick={() => {
                    setTool("draw");
                    setAnnouncement("Draw tool active. Drag through adjacent tiles.");
                  }}
                >
                  <span aria-hidden="true">＋</span> Draw
                </button>
                <button
                  type="button"
                  className={tool === "erase" ? "active" : ""}
                  aria-pressed={tool === "erase"}
                  onClick={() => {
                    setTool("erase");
                    setAnnouncement("Erase tool active. Tap a tile or drag over track.");
                  }}
                >
                  <span aria-hidden="true">×</span> Erase
                </button>
              </div>

              <div className="action-buttons">
                <button
                  type="button"
                  className="undo-button"
                  onClick={undoTrackEdit}
                  disabled={undoStack.length === 0}
                  title="Undo last track edit (Command or Control Z)"
                  aria-label="Undo last track edit"
                  aria-keyshortcuts="Control+Z Meta+Z"
                >
                  <span aria-hidden="true">↶</span> Undo
                </button>
                {runState === "running" ? (
                  <button type="button" className="run-primary" onClick={pause}>
                    <span aria-hidden="true">Ⅱ</span> Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    className="run-primary"
                    onClick={run}
                    disabled={runState === "loading"}
                  >
                    <span aria-hidden="true">▶</span>{" "}
                    {runState === "paused" ? "Resume" : "Run"}
                  </button>
                )}
              </div>

              <label className="speed-control">
                <span id="speed-label" className="sr-only">
                  Train speed
                </span>
                <input
                  id="train-speed"
                  type="range"
                  min={MIN_SPEED}
                  max={MAX_SPEED}
                  step="any"
                  value={speed}
                  onChange={adjustSpeed}
                  aria-labelledby="speed-label"
                  aria-valuetext={`${speed.toFixed(1)} times normal speed`}
                />
                {speedNotice && (
                  <output
                    key={speedNotice.serial}
                    className="speed-feedback"
                    htmlFor="train-speed"
                    aria-hidden="true"
                  >
                    {speedNotice.value.toFixed(1)}×
                  </output>
                )}
              </label>

              <div
                className={`run-status ${statusTone(runState)}`}
                aria-hidden="true"
              >
                <span className="status-signal" />
                <span>{statusText}</span>
              </div>
            </div>

            <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
              {announcement}
            </p>
          </section>

          <aside className="side-rail" aria-label="Puzzle guide and utilities">
            <section className="info-card mission-card">
              <p className="section-label">Dispatch note</p>
              <h2>
                {trainCount} {trainCount === 1 ? "train" : "trains"}.{" "}
                {goals.length} {goals.length === 1 ? "goal" : "goals"}.
                {rockCount > 0
                  ? ` ${rockCount} ${rockCount === 1 ? "rock" : "rocks"}.`
                  : ""}
              </h2>
              <p>
                {puzzle.description} Match every train color to a GOAL and
                follow each marked entry arrow.
              </p>
              {activeCampaign.localOnly && (
                <p className="local-campaign-note">
                  Local legacy import · rights unknown (NOASSERTION). This
                  puzzle is stored only in this browser.
                </p>
              )}
              <ol className="mission-steps">
                <li>
                  <span>1</span>
                  Drag across neighboring tiles to lay track.
                </li>
                <li>
                  <span>2</span>
                  {puzzle.tags?.includes("merging")
                    ? "Finish every loose end. Draw the second route into the shared rail to make a combiner."
                    : "Finish every loose end. Draw through an occupied tile to add a crossing or switch route."}
                </li>
                <li>
                  <span>3</span>
                  Run and watch the delivery.
                </li>
              </ol>
            </section>

            <details className="info-card instruction-card">
              <summary>Touch & keyboard guide</summary>
              <div className="details-body">
                <p>
                  <strong>Touch or mouse:</strong> drag through adjacent cells.
                  Switch to Erase, then tap a tile or drag across track. With a
                  mouse, right-drag erases from either tool. Tap a switch to
                  change its highlighted route.
                </p>
                <p>
                  <strong>Keyboard:</strong> use arrows to move. Shift + arrow
                  draws; Alt/Option + arrow erases. Space selects two adjacent
                  cells. Enter changes a switch; Delete or Backspace erases a
                  tile. Escape cancels a selection.
                </p>
                <p>
                  Every train and queue chip carries a color label, such as{" "}
                  <b>R</b>, <b>B</b>, or <b>Y</b>, so color is never the only
                  clue.
                </p>
              </div>
            </details>

            <section className="info-card share-card">
              <p className="section-label">Track draft</p>
              <h2>Keep the rails open</h2>
              <p>
                Export portable track JSON tied to this exact puzzle revision,
                or bring a saved {puzzle.title} route back into this browser.
              </p>
              <div className="share-actions">
                <button type="button" onClick={exportSolution}>
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Import JSON
                </button>
                <input
                  ref={fileInputRef}
                  className="sr-only"
                  type="file"
                  accept="application/json,.json"
                  onChange={importSolution}
                  tabIndex={-1}
                />
              </div>
            </section>

            <section className="info-card offline-card">
              <div className="offline-head">
                <span
                  className={`offline-icon ${offlineReady ? "ready" : ""}`}
                  aria-hidden="true"
                >
                  ↓
                </span>
                <div>
                  <p className="section-label">Pocket yard</p>
                  <h2>
                    {installed
                      ? "Installed"
                      : offlineReady
                        ? "Offline ready"
                        : "Preparing offline play"}
                  </h2>
                </div>
              </div>
              <p>
                Your current track stays on this device. After the first visit,
                the starter yard can reopen without a connection.
              </p>
              {installPrompt ? (
                <button type="button" className="install-button" onClick={install}>
                  Install OpenTrainyard
                </button>
              ) : (
                <p className="install-help">
                  Install from your browser menu using “Add to Home Screen.”
                </p>
              )}
            </section>
          </aside>
        </div>
      </main>

      <footer className="site-footer">
        <span>
          {activeCampaign.localOnly
            ? "Browser-local legacy puzzle"
            : "Clean-room starter puzzles"}
        </span>
        <span aria-hidden="true">·</span>
        <span>{puzzle.ruleset}</span>
        <span aria-hidden="true">·</span>
        <span>Local-first preview</span>
      </footer>
    </div>
  );
}
