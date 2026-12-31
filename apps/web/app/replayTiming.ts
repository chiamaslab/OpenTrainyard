export function switchChangeDelayMs(
  tick: number,
  motionStepMs: number,
): number {
  return Math.max(0, tick) * motionStepMs;
}
