// After a new website version goes live, a tab that was opened before it still runs the old
// code. When that tab opens a screen it has not loaded yet, it asks for a code file from the old
// version, which the website no longer has, and the screen fails. Reloading the page fixes it.

export const STALE_BUILD_RELOAD_KEY = 'clipex:stale-build-reload-at';

/** How long after an automatic reload a second one is held back, so a real fault cannot loop. */
const RELOAD_GUARD_MS = 60_000;

type ReloadStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** True when the error says a code file from the website could not be loaded. */
export function isStaleBuildError(error: { name?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.name === 'ChunkLoadError') return true;
  return /Loading (CSS )?chunk [\w-]+ failed|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
    error.message || '',
  );
}

/**
 * Records an automatic reload and says whether to do it: yes unless one already happened in the
 * last minute. Without working storage it says no, so the person reloads with the button instead.
 */
export function claimStaleBuildReload(storage: ReloadStorage | null | undefined, now = Date.now()): boolean {
  if (!storage) return false;
  try {
    const last = Number(storage.getItem(STALE_BUILD_RELOAD_KEY) || 0);
    if (last && now - last < RELOAD_GUARD_MS) return false;
    storage.setItem(STALE_BUILD_RELOAD_KEY, String(now));
    return true;
  } catch {
    return false;
  }
}
