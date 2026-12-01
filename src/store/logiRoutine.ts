// Today's logi routine in the task list, through the logiRoutine Cloud Function.
//
// Pulled, not pushed: on start, when the app comes back to the front, every
// few minutes while visible, and when the task sheet opens. A tick made here
// goes to logi at once; until logi confirms it, the fetch does not undo it.

import { httpsCallable } from 'firebase/functions';
import { getFunctionsClient } from '../platform/functions';
import { readRoutine, type LogiRoutine } from '../core/logiTasks';
import { setLogiTickHandler, useStore } from './useStore';
import type { Task } from '../types';

const POLL_MS = 3 * 60_000;
const PENDING_KEY = 'mora.logiPending';
const MAX_RETRIES = 5;
const MAX_AGE_MS = 2 * 86_400_000;

type Call = { action: 'get' } | { action: 'tick'; date: string; itemId: string; on: boolean };
type PendingEntry = { date: string; itemId: string; on: boolean; retries?: number };

function isRecentDate(dateStr: string): boolean {
  const ts = Date.parse(`${dateStr}T00:00:00Z`);
  return Number.isFinite(ts) && Date.now() - ts <= MAX_AGE_MS;
}

function loadPending(): Map<string, PendingEntry> {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    if (!raw) return new Map();
    const parsed = JSON.parse(raw) as Record<string, PendingEntry>;
    return new Map(
      Object.entries(parsed).filter(
        ([, v]) => v && typeof v.date === 'string' && isRecentDate(v.date) && typeof v.itemId === 'string' && typeof v.on === 'boolean',
      ),
    );
  } catch {
    return new Map();
  }
}

function savePending(map: Map<string, PendingEntry>): void {
  try {
    if (map.size === 0) localStorage.removeItem(PENDING_KEY);
    else localStorage.setItem(PENDING_KEY, JSON.stringify(Object.fromEntries(map)));
  } catch {
    // Private mode or quota exceeded.
  }
}

function pendingBoolMap(map: Map<string, PendingEntry>): Map<string, boolean> {
  return new Map([...map.entries()].map(([id, v]) => [id, v.on]));
}

let refreshNow: (() => void) | null = null;

/** Fetches again soon, if the sync is running (the task sheet calls this on open). */
export function refreshLogiRoutine() {
  refreshNow?.();
}

export function startLogiRoutine(): () => void {
  const call = httpsCallable<Call, { snapshot: unknown; error: string | null }>(getFunctionsClient(), 'logiRoutine');
  const pendingEntries = loadPending();
  const pending = pendingBoolMap(pendingEntries);
  const retryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  let stopped = false;
  let inFlight = false;
  let lastAt = 0;
  let last: LogiRoutine | null = null;

  const clearRetryTimer = (id: string) => {
    const prev = retryTimers.get(id);
    if (prev) {
      clearTimeout(prev);
      retryTimers.delete(id);
    }
  };

  const apply = (raw: unknown, error: string | null) => {
    const r: LogiRoutine | null = readRoutine(raw);
    if (!r || stopped) return;
    last = r;
    useStore.getState().applyLogiRoutine(r, pending);
    useStore.getState().setLogiSync({ state: error ? 'error' : 'ok', message: error ?? '', at: Date.now() });
  };

  const fail = (e: unknown) => {
    if (stopped) return;
    const message = (e as { message?: string })?.message ?? 'logi unreachable';
    useStore.getState().setLogiSync({ ...useStore.getState().logiSync, state: 'error', message });
  };

  const fetchNow = async () => {
    if (stopped || inFlight) return;
    inFlight = true;
    lastAt = Date.now();
    if (useStore.getState().logiSync.state === 'idle') useStore.getState().setLogiSync({ state: 'loading', message: '', at: 0 });
    try {
      const res = await call({ action: 'get' });
      apply(res.data.snapshot, res.data.error);
    } catch (e) {
      fail(e);
    } finally {
      inFlight = false;
    }
  };

  const tickEntry = async (id: string, entry: PendingEntry) => {
    if (stopped) return;
    clearRetryTimer(id);
    pending.set(id, entry.on);
    pendingEntries.set(id, entry);
    savePending(pendingEntries);
    try {
      const res = await call({ action: 'tick', date: entry.date, itemId: entry.itemId, on: entry.on });
      if (stopped) return;
      if (pendingEntries.get(id) === entry) {
        pending.delete(id);
        pendingEntries.delete(id);
        savePending(pendingEntries);
      }
      apply(res.data.snapshot, res.data.error);
    } catch (e) {
      if (stopped) return;
      fail(e);
      if (pendingEntries.get(id) !== entry) return;
      const retries = (entry.retries ?? 0) + 1;
      if (retries > MAX_RETRIES) {
        pending.delete(id);
        pendingEntries.delete(id);
        savePending(pendingEntries);
        return;
      }
      const nextEntry: PendingEntry = { ...entry, retries };
      pendingEntries.set(id, nextEntry);
      savePending(pendingEntries);
      const tId = setTimeout(() => {
        retryTimers.delete(id);
        const current = pendingEntries.get(id);
        if (!stopped && current === nextEntry) void tickEntry(id, current);
      }, 30_000);
      retryTimers.set(id, tId);
    }
  };

  const tick = async (t: Task) => {
    if (!t.logi) return;
    await tickEntry(t.id, { date: t.logi.date, itemId: t.logi.itemId, on: t.done, retries: 0 });
  };

  setLogiTickHandler((t) => void tick(t));
  // Tasks or hidden ids that came from another device: add what is missing, drop what is hidden.
  const unsubStore = useStore.subscribe((s, prev) => {
    if (last && (s.tasks !== prev.tasks || s.logiHidden !== prev.logiHidden)) s.applyLogiRoutine(last, pending, true);
  });
  refreshNow = () => {
    // A sheet opened right after a fetch does not need another one.
    if (Date.now() - lastAt > 10_000) void fetchNow();
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible') refreshNow?.();
  };
  document.addEventListener('visibilitychange', onVisible);
  const timer = setInterval(() => {
    if (document.visibilityState === 'visible') void fetchNow();
  }, POLL_MS);
  void fetchNow().finally(() => {
    for (const [id, entry] of [...pendingEntries.entries()]) {
      if (!stopped) void tickEntry(id, entry);
    }
  });

  return () => {
    stopped = true;
    refreshNow = null;
    setLogiTickHandler(null);
    unsubStore();
    clearInterval(timer);
    for (const tId of retryTimers.values()) clearTimeout(tId);
    retryTimers.clear();
    document.removeEventListener('visibilitychange', onVisible);
    useStore.getState().setLogiSync({ state: 'idle', message: '', at: 0 });
  };
}
