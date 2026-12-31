import type { CSSProperties } from "react";

import type { Side } from "./engine";
import {
  isPassiveDoubleTopology,
  isSwitchTopology,
} from "./trackTopology";

export type DraftTrackSegment =
  | readonly [Side]
  | readonly [Side, Side];

/**
 * The small structural surface the renderer needs. Canonical TrackCell values
 * and mutable in-browser draft cells are both assignable to this shape.
 */
export type DraftTrackCell = {
  segments: readonly DraftTrackSegment[];
  active: number;
};

type TrackGlyphStyle = CSSProperties & {
  "--switch-angle"?: string;
};

export type TrackGlyphProps = {
  track: DraftTrackCell;
  /**
   * During a run, the engine's live switch state can override the solution's
   * initial active segment without mutating the saved draft.
   */
  activeSegment?: number;
  className?: string;
};

const SIDE_ANGLE: Record<Side, number> = {
  top: -90,
  right: 0,
  bottom: 90,
  left: 180,
};

const SEGMENT_CLASS: Record<string, string> = {
  bottom: "track-bottom",
  "bottom,top": "track-top-bottom",
  left: "track-left",
  "left,right": "track-left-right",
  "left,top": "track-left-top",
  right: "track-right",
  "right,top": "track-top-right",
  "bottom,left": "track-left-bottom",
  "bottom,right": "track-bottom-right",
  top: "track-top",
};

const SEGMENT_PATH: Record<string, string> = {
  bottom: "M 50 50 L 50 100",
  "bottom,top": "M 50 0 L 50 100",
  left: "M 0 50 L 50 50",
  "left,right": "M 0 50 L 100 50",
  "left,top": "M 0 50 Q 50 50 50 0",
  right: "M 50 50 L 100 50",
  "right,top": "M 50 0 Q 50 50 100 50",
  "bottom,left": "M 0 50 Q 50 50 50 100",
  "bottom,right": "M 50 100 Q 50 50 100 50",
  top: "M 50 0 L 50 50",
};

function segmentKey(segment: DraftTrackSegment): string {
  return [...segment].sort().join(",");
}

export function trackSegmentClass(
  segment: DraftTrackSegment,
): string {
  return SEGMENT_CLASS[segmentKey(segment)] ?? "";
}

function trackSegmentPath(segment: DraftTrackSegment): string {
  return SEGMENT_PATH[segmentKey(segment)] ?? "";
}

export function isPassiveCrossing(track: DraftTrackCell): boolean {
  if (track.segments.length !== 2) return false;
  const classes = new Set(track.segments.map(trackSegmentClass));
  return (
    classes.has("track-left-right") &&
    classes.has("track-top-bottom")
  );
}

function normalizedActiveIndex(
  track: DraftTrackCell,
  activeSegment: number | undefined,
): number {
  const candidate = activeSegment ?? track.active;
  return Number.isInteger(candidate) &&
    candidate >= 0 &&
    candidate < track.segments.length
    ? candidate
    : 0;
}

function activeBranchSide(
  track: DraftTrackCell,
  activeIndex: number,
): Side {
  const active = track.segments[activeIndex];
  const alternate = track.segments[activeIndex === 0 ? 1 : 0];
  const sharedSide = active?.find((side) => alternate?.includes(side));
  return (
    active?.find((side) => side !== sharedSide) ??
    active?.[1] ??
    "right"
  );
}

export function TrackGlyph({
  track,
  activeSegment,
  className,
}: TrackGlyphProps) {
  const segments = track.segments.slice(0, 2);
  if (segments.length === 0) return null;

  const crossing = isPassiveCrossing(track);
  const passiveDouble = isPassiveDoubleTopology(track);
  const switchTrack = isSwitchTopology(track);
  const activeIndex = normalizedActiveIndex(track, activeSegment);
  const orderedSegments = switchTrack
    ? segments
        .map((segment, index) => ({ segment, index }))
        .sort(({ index: left }, { index: right }) => {
          if (left === activeIndex) return 1;
          if (right === activeIndex) return -1;
          return left - right;
        })
    : segments.map((segment, index) => ({ segment, index }));
  const activePath = switchTrack
    ? trackSegmentPath(segments[activeIndex])
    : "";
  const switchStyle: TrackGlyphStyle = switchTrack
    ? {
        "--switch-angle": `${SIDE_ANGLE[activeBranchSide(track, activeIndex)]}deg`,
      }
    : {};
  const modeClass = crossing
    ? "track-stack-crossing"
    : passiveDouble
      ? "track-stack-passive"
      : switchTrack
        ? "track-stack-switch"
        : segments.length === 2
          ? "track-stack-draft"
          : "track-stack-single";

  return (
    <span
      className={`track-stack ${modeClass}${className ? ` ${className}` : ""}`}
      aria-hidden="true"
    >
      {orderedSegments.map(({ segment, index }) => {
        const shapeClass = trackSegmentClass(segment);
        if (!shapeClass) return null;
        const stateClass = passiveDouble
          ? "is-passive"
          : !switchTrack
            ? "is-draft"
            : index === activeIndex
              ? "is-active"
              : "is-inactive";

        return (
          <span
            key={`${index}-${segmentKey(segment)}`}
            className={`track-glyph track-segment ${shapeClass} ${stateClass}`}
          />
        );
      })}

      {crossing && <span className="track-crossing-cue" />}

      {switchTrack && activePath && (
        <>
          <svg
            className="track-active-route"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            focusable="false"
          >
            <path d={activePath} />
          </svg>
          <span className="track-switch-indicator" style={switchStyle} />
        </>
      )}
    </span>
  );
}
