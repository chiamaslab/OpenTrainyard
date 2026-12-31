export const DEV_NEXT_DOUBLE_TAP_MS = 350;
export const DEV_NEXT_HOLD_MS = 500;

export function isLocalDevelopmentHost(
  hostname: string,
  port: string,
): boolean {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    normalized === "localhost" ||
    normalized === "::1" ||
    normalized.endsWith(".local")
  ) {
    return true;
  }
  if (port === "3000" || port === "3001") return true;
  if (
    /^127\./.test(normalized) ||
    /^10\./.test(normalized) ||
    /^192\.168\./.test(normalized) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(normalized)
  ) {
    return true;
  }
  const tailnet = normalized.match(/^100\.(\d{1,3})\./);
  return Boolean(
    tailnet &&
      Number(tailnet[1]) >= 64 &&
      Number(tailnet[1]) <= 127,
  );
}

export function isRapidSecondTap(
  previousTap: number,
  currentTap: number,
): boolean {
  return (
    previousTap > 0 &&
    currentTap >= previousTap &&
    currentTap - previousTap <= DEV_NEXT_DOUBLE_TAP_MS
  );
}
