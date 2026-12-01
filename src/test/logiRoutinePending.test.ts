import { afterEach, describe, it, expect, beforeEach, vi } from 'vitest';
import { useStore } from '../store/useStore';
import { logiTaskId, type LogiRoutine } from '../core/logiTasks';

const callMock = vi.fn();
vi.mock('firebase/functions', () => ({
  httpsCallable: () => (...args: unknown[]) => callMock(...args),
}));
vi.mock('../platform/functions', () => ({
  getFunctionsClient: () => ({}),
}));

const DAY = new Date().toISOString().slice(0, 10);
const routine: LogiRoutine = {
  date: DAY,
  items: [
    { id: 'a', text: 'Read', group: 'Morning', minutes: 50, category: 'learn', done: false },
  ],
};

function createMockLocalStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
    clear: () => store.clear(),
    get length() { return store.size; },
    key: (i: number) => [...store.keys()][i] ?? null,
  };
}

describe('logiRoutine pending persistence', () => {
  beforeEach(() => {
    useStore.setState(useStore.getInitialState());
    vi.stubGlobal('localStorage', createMockLocalStorage());
    callMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('persists failed ticks across restart and retries them on next start', async () => {
    const { startLogiRoutine } = await import('../store/logiRoutine');
    callMock
      .mockResolvedValueOnce({ data: { snapshot: routine, error: null } })
      .mockRejectedValueOnce(new Error('offline'));

    const stop1 = startLogiRoutine();
    await vi.waitFor(() => expect(useStore.getState().tasks.length).toBe(1));
    const id = logiTaskId(DAY, 'a');
    useStore.getState().toggleTask(id);
    await vi.waitFor(() => expect(localStorage.getItem('mora.logiPending')).toContain(id));
    stop1();

    callMock.mockReset();
    callMock
      .mockResolvedValueOnce({ data: { snapshot: routine, error: null } })
      .mockResolvedValueOnce({
        data: {
          snapshot: { ...routine, items: [{ ...routine.items[0], done: true }] },
          error: null,
        },
      });

    const stop2 = startLogiRoutine();
    await vi.waitFor(() => expect(callMock).toHaveBeenCalledWith({ action: 'tick', date: DAY, itemId: 'a', on: true }));
    await vi.waitFor(() => expect(localStorage.getItem('mora.logiPending')).toBeNull());
    stop2();
  });

  it('does not let a late tick success delete a newer pending toggle', async () => {
    const { startLogiRoutine } = await import('../store/logiRoutine');
    let resolveFirst!: (v: unknown) => void;
    let rejectSecond!: (e: unknown) => void;
    callMock
      .mockResolvedValueOnce({ data: { snapshot: routine, error: null } })
      .mockImplementationOnce(() => new Promise((res) => { resolveFirst = res; }))
      .mockImplementationOnce(() => new Promise((_, rej) => { rejectSecond = rej; }));

    const stop = startLogiRoutine();
    await vi.waitFor(() => expect(useStore.getState().tasks.length).toBe(1));
    const id = logiTaskId(DAY, 'a');

    // Toggle on (in-flight), then toggle off (newer).
    useStore.getState().toggleTask(id);
    useStore.getState().toggleTask(id);
    await vi.waitFor(() => expect(callMock).toHaveBeenCalledTimes(3));

    // Late success of the first ("on") call must keep the newer ("off") pending entry.
    resolveFirst({ data: { snapshot: { ...routine, items: [{ ...routine.items[0], done: true }] }, error: null } });
    await Promise.resolve();
    await Promise.resolve();
    expect(localStorage.getItem('mora.logiPending')).toContain('"on":false');

    rejectSecond(new Error('offline'));
    await vi.waitFor(() => expect(localStorage.getItem('mora.logiPending')).toContain('"on":false'));
    stop();
  });
});
