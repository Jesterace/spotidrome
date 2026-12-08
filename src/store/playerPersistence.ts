import type { QueueItem, RepeatMode } from "./playerStore";

// Saved player state, so a relaunch picks up where you left off.
// Lives in localStorage (song metadata only, nothing sensitive).
const STORAGE_KEY = "spotidrome.player";
const VERSION = 1;

export interface SavedPlayer {
  queue: QueueItem[];
  /** queueIds in album/playlist order, only needed while shuffle is on. */
  originalOrder: string[] | null;
  currentIndex: number;
  position: number;
  shuffle: boolean;
  repeat: RepeatMode;
  volume: number;
}

export interface RestoredPlayer {
  queue: QueueItem[];
  originalQueue: QueueItem[];
  currentIndex: number;
  position: number;
  shuffle: boolean;
  repeat: RepeatMode;
  volume: number;
}

function isRepeat(value: unknown): value is RepeatMode {
  return value === "off" || value === "all" || value === "one";
}

export function loadSavedPlayer(): RestoredPlayer | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<SavedPlayer> & { v?: number };
    if (data.v !== VERSION || !Array.isArray(data.queue)) return null;

    const queue = data.queue.filter(
      (q): q is QueueItem =>
        !!q && typeof q.id === "string" && typeof q.queueId === "string" && typeof q.title === "string",
    );
    const byId = new Map(queue.map((q) => [q.queueId, q]));
    let originalQueue = queue;
    if (data.shuffle && Array.isArray(data.originalOrder)) {
      const ordered = data.originalOrder
        .map((id) => byId.get(id))
        .filter((q): q is QueueItem => q !== undefined);
      if (ordered.length === queue.length) originalQueue = ordered;
    }

    const index = typeof data.currentIndex === "number" ? Math.trunc(data.currentIndex) : -1;
    const currentIndex = index >= 0 && index < queue.length ? index : queue.length ? 0 : -1;
    const position =
      typeof data.position === "number" && Number.isFinite(data.position) && data.position > 0
        ? data.position
        : 0;
    const volume =
      typeof data.volume === "number" && Number.isFinite(data.volume)
        ? Math.max(0, Math.min(1, data.volume))
        : 0.8;

    return {
      queue,
      originalQueue,
      currentIndex,
      position,
      shuffle: Boolean(data.shuffle),
      repeat: isRepeat(data.repeat) ? data.repeat : "off",
      volume,
    };
  } catch {
    return null;
  }
}

export function savePlayer(state: SavedPlayer) {
  const payload = {
    v: VERSION,
    ...state,
    originalOrder: state.shuffle ? state.originalOrder : null,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Probably a huge queue over the storage quota: keep the settings at least.
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...payload, queue: [], originalOrder: null, currentIndex: -1, position: 0 }),
      );
    } catch {
      // Storage unavailable; nothing will be remembered this time.
    }
  }
}
