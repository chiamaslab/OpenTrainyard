export const ACTIVE_CONTENT_KEY = "opentrainyard:active-content:v2";
export const LEGACY_ACTIVE_PUZZLE_KEY =
  "opentrainyard:active-puzzle:v1";
export const LEGACY_FIRST_DELIVERY_KEY =
  "opentrainyard:starter:first-delivery:v1";
export const DRAFT_STORAGE_PREFIX = "opentrainyard:draft:v1:";
export const COMPLETED_PUZZLE_PREFIX = "opentrainyard:solved:v1:";

const GAMEPLAY_STORAGE_KEYS = new Set([
  ACTIVE_CONTENT_KEY,
  LEGACY_ACTIVE_PUZZLE_KEY,
  LEGACY_FIRST_DELIVERY_KEY,
]);

type ProgressStorage = Pick<
  Storage,
  "key" | "length" | "removeItem"
>;

export function puzzleCompletionKey(
  puzzleId: string,
  contentHash: string,
): string {
  return `${COMPLETED_PUZZLE_PREFIX}${puzzleId}:${contentHash}`;
}

export function loadCompletedPuzzleKeys(
  storage: Pick<Storage, "key" | "length">,
): Set<string> {
  return new Set(
    Array.from(
      { length: storage.length },
      (_, index) => storage.key(index),
    ).filter(
      (key): key is string =>
        key !== null && key.startsWith(COMPLETED_PUZZLE_PREFIX),
    ),
  );
}

/**
 * Removes only restorable gameplay state. Preferences such as train speed are
 * intentionally retained, and the user-installed legacy pack is left intact
 * in IndexedDB because it is content, not progress.
 */
export function clearSavedGameplayProgress(
  storage: ProgressStorage,
): number {
  const keys = Array.from(
    { length: storage.length },
    (_, index) => storage.key(index),
  ).filter((key): key is string => key !== null);
  const progressKeys = keys.filter(
    (key) =>
      GAMEPLAY_STORAGE_KEYS.has(key) ||
      key.startsWith(DRAFT_STORAGE_PREFIX) ||
      key.startsWith(COMPLETED_PUZZLE_PREFIX),
  );

  for (const key of progressKeys) {
    storage.removeItem(key);
  }
  return progressKeys.length;
}
