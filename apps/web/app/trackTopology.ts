import type { Side } from "./engine.ts";

export type TrackTopology = {
  segments: readonly (readonly Side[])[];
};

function hasTwoCompleteSegments(track: TrackTopology): boolean {
  return (
    track.segments.length === 2 &&
    track.segments.every((segment) => segment.length === 2)
  );
}

export function sharedTrackSideCount(track: TrackTopology): number {
  if (!hasTwoCompleteSegments(track)) return 0;
  const [first, second] = track.segments;
  return first.filter((side) => second.includes(side)).length;
}

/**
 * A real switch has a common trunk: exactly one side belongs to both routes.
 */
export function isSwitchTopology(track: TrackTopology): boolean {
  return hasTwoCompleteSegments(track) && sharedTrackSideCount(track) === 1;
}

/**
 * Disjoint routes share no side. This covers the straight crossing and both
 * pairs of opposite corner curves; none of them has switch state.
 */
export function isPassiveDoubleTopology(track: TrackTopology): boolean {
  return hasTwoCompleteSegments(track) && sharedTrackSideCount(track) === 0;
}
