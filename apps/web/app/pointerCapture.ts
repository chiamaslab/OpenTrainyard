type PointerCaptureTarget = Pick<
  Element,
  "hasPointerCapture" | "releasePointerCapture" | "setPointerCapture"
>;

/**
 * Pointer capture is an enhancement for continuing a drag outside the board,
 * not a requirement for editing. Mobile WebKit can report a pointer inactive
 * while dispatching the end of that same gesture, so capture failures must not
 * abort or surface as application errors.
 */
export function safelySetPointerCapture(
  target: PointerCaptureTarget,
  pointerId: number,
): boolean {
  try {
    target.setPointerCapture(pointerId);
    return true;
  } catch {
    return false;
  }
}

export function safelyReleasePointerCapture(
  target: PointerCaptureTarget,
  pointerId: number,
): boolean {
  try {
    if (!target.hasPointerCapture(pointerId)) return false;
    target.releasePointerCapture(pointerId);
    return true;
  } catch {
    return false;
  }
}
