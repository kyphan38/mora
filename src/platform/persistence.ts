import type { Task, Session, SoundConfig, SessionSetup, Corner, CustomTrack, Note, Phase, LogiLink } from '../types';

export const PERSIST_VERSION = 2;

export interface PersistedState {
  version: number;
  tasks: Task[];
  sessions: Session[];
  sound: SoundConfig;
  setup: SessionSetup;
  corner: Corner | null;
  roomBackground?: 'color' | 'scene';
  elapsedSec?: number;
  isRunning?: boolean;
  sessionActive?: boolean;
  /** Task picked for the clock. A new key: the old `activeTaskId` was an automatic pick and is ignored. */
  pickedTaskId?: string | null;
  autoContinue?: boolean;
  customTracks?: CustomTrack[];
  phase?: Phase;
  lastFocusSec?: number;
  focusStartedAt?: number | null;
  lastSessionId?: string | null;
  notes?: Note[];
  cycleCount?: number;
  longBreak?: boolean;
  dailyGoalMin?: number;
  muted?: boolean;
  logi?: LogiLink;
  hiddenScenes?: string[];
  sceneByTime?: boolean;
  logiHidden?: string[];
}

export interface StorageAdapter {
  load(): Promise<PersistedState | null>;
  save(state: PersistedState): Promise<void>;
  /** Synchronous write for pagehide/unload handlers where async promises may not settle. */
  saveSync?(state: PersistedState): void;
}

export function createMemoryAdapter(seed?: PersistedState | null): StorageAdapter {
  let data: PersistedState | null = seed ?? null;
  return {
    async load() {
      return data ? JSON.parse(JSON.stringify(data)) : null;
    },
    async save(state) {
      data = JSON.parse(JSON.stringify(state));
    },
    saveSync(state) {
      data = JSON.parse(JSON.stringify(state));
    },
  };
}

export function createLocalStorageAdapter(key = 'mora-state'): StorageAdapter {
  const writeSync = (state: PersistedState) => {
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      // Private mode or storage quota full.
    }
  };
  return {
    async load() {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        return JSON.parse(raw) as PersistedState;
      } catch {
        return null;
      }
    },
    async save(state) {
      writeSync(state);
    },
    saveSync: writeSync,
  };
}

export function selectAdapter(): StorageAdapter {
  return createLocalStorageAdapter();
}

export function toPersisted(s: {
  tasks: Task[];
  sessions: Session[];
  sound: SoundConfig;
  setup: SessionSetup;
  corner: Corner | null;
  roomBackground: 'color' | 'scene';
  elapsedSec?: number;
  isRunning?: boolean;
  sessionActive?: boolean;
  activeTaskId?: string | null;
  autoContinue?: boolean;
  customTracks?: CustomTrack[];
  phase?: Phase;
  lastFocusSec?: number;
  focusStartedAt?: number | null;
  lastSessionId?: string | null;
  notes?: Note[];
  cycleCount?: number;
  longBreak?: boolean;
  dailyGoalMin?: number;
  muted?: boolean;
  logi?: LogiLink;
  hiddenScenes?: string[];
  sceneByTime?: boolean;
  logiHidden?: string[];
}): PersistedState {
  return {
    version: PERSIST_VERSION,
    tasks: s.tasks,
    sessions: s.sessions,
    sound: s.sound,
    setup: s.setup,
    corner: s.corner,
    roomBackground: s.roomBackground,
    elapsedSec: s.elapsedSec ?? 0,
    isRunning: s.isRunning ?? false,
    sessionActive: s.sessionActive ?? false,
    pickedTaskId: s.activeTaskId ?? null,
    autoContinue: s.autoContinue ?? false,
    customTracks: s.customTracks ?? [],
    phase: s.phase ?? 'focus',
    lastFocusSec: s.lastFocusSec ?? 0,
    focusStartedAt: s.focusStartedAt ?? null,
    lastSessionId: s.lastSessionId ?? null,
    notes: s.notes ?? [],
    cycleCount: s.cycleCount ?? 0,
    longBreak: s.longBreak ?? false,
    dailyGoalMin: s.dailyGoalMin ?? 0,
    muted: s.muted ?? false,
    ...(s.logi ? { logi: s.logi } : {}),
    hiddenScenes: s.hiddenScenes ?? [],
    sceneByTime: s.sceneByTime ?? true,
    logiHidden: s.logiHidden ?? [],
  };
}

export function migrate(raw: PersistedState | null): PersistedState | null {
  if (!raw) return null;
  return {
    ...raw,
    version: PERSIST_VERSION,
    sound: raw.sound ? { ...raw.sound, customTrackId: raw.sound.customTrackId ?? null } : raw.sound,
    customTracks: raw.customTracks ?? [],
  };
}
