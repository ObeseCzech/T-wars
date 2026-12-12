// Saved progress: which levels are unlocked. Stored in localStorage, the browser's small
// per-site key/value store. It survives reloads and works offline, and later the PWA and
// the Tauri/Capacitor shells keep it too.

const KEY = 'filament.progress.v1';

interface Progress {
  /** Ids of the levels you have beaten. Ids, not numbers, so reordering levels is safe. */
  cleared: string[];
}

/**
 * Reads progress. Anything unexpected (first visit, storage disabled in private mode,
 * a value written by an older version) falls back to "nothing cleared" instead of crashing.
 */
export function loadProgress(): Progress {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'cleared' in parsed &&
      Array.isArray(parsed.cleared)
    ) {
      return { cleared: parsed.cleared.filter((id): id is string => typeof id === 'string') };
    }
  } catch {
    // Storage blocked or corrupt JSON: start fresh.
  }
  return { cleared: [] };
}

export function markCleared(levelId: string): void {
  const progress = loadProgress();
  if (progress.cleared.includes(levelId)) return;
  progress.cleared.push(levelId);
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // Storage full or blocked: the game still works, it just will not remember.
  }
}
