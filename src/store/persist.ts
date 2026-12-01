import { useStore } from './useStore';
import {
  type StorageAdapter,
  selectAdapter,
  toPersisted,
  migrate,
} from '../platform/persistence';

const CLOCK_SAVE_MS = 15_000;
const CLOCK_KEYS = new Set(['elapsedSec', 'runSyncAt', 'lastEvent']);

function onlyClockChanged(state: object, prev: object): boolean {
  const a = state as Record<string, unknown>;
  const b = prev as Record<string, unknown>;
  let changed = false;
  for (const k of Object.keys(a)) {
    if (a[k] === b[k]) continue;
    if (!CLOCK_KEYS.has(k)) return false;
    changed = true;
  }
  return changed;
}

export interface PersistHandle {
  unsubscribe: () => void;
  saveNow: () => Promise<void>;
}

export async function initPersistence(
  adapter?: StorageAdapter,
  opts?: { debounceMs?: number },
): Promise<PersistHandle> {
  const a = adapter ?? selectAdapter();
  const debounceMs = opts?.debounceMs ?? 300;

  const loaded = migrate(await a.load());
  if (loaded) {
    useStore.getState().hydrate(loaded);
    // A session always comes back paused: the time the app was closed is not focus time.
    if (useStore.getState().isRunning) useStore.getState().setIsRunning(false);
  }

  let timer: ReturnType<typeof setTimeout> | null = null;

  let lastSaveAt = 0;
  const doSave = async () => {
    lastSaveAt = Date.now();
    try {
      const snap = useStore.getState();
      await a.save(toPersisted(snap));
    } catch {
      // swallow
    }
  };

  const flushSync = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    lastSaveAt = Date.now();
    try {
      const payload = toPersisted(useStore.getState());
      if (a.saveSync) a.saveSync(payload);
      else void a.save(payload);
    } catch {
      // swallow
    }
  };

  const unsub = useStore.subscribe((state, prev) => {
    // The clock changes every second; writing the file that often is wasteful.
    // Clock-only changes are saved at most every CLOCK_SAVE_MS.
    if (onlyClockChanged(state, prev) && Date.now() - lastSaveAt < CLOCK_SAVE_MS) return;
    if (timer) clearTimeout(timer);
    if (debounceMs <= 0) {
      doSave();
    } else {
      timer = setTimeout(doSave, debounceMs);
    }
  });

  const onVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') flushSync();
  };
  const onPageHide = () => flushSync();
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
  if (typeof window !== 'undefined') window.addEventListener('pagehide', onPageHide);

  return {
    unsubscribe: () => {
      if (timer) clearTimeout(timer);
      unsub();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
      if (typeof window !== 'undefined') window.removeEventListener('pagehide', onPageHide);
    },
    saveNow: async () => {
      if (timer) clearTimeout(timer);
      timer = null;
      await doSave();
    },
  };
}
