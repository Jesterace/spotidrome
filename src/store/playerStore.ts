import { create } from "zustand";
import type { SubsonicSong } from "../types/subsonic";

export type RepeatMode = "off" | "all" | "one";

export interface QueueItem extends SubsonicSong {
  queueId: string;
}

function toQueueItems(songs: SubsonicSong[]): QueueItem[] {
  return songs.map((song) => ({
    ...song,
    queueId: `${song.id}-${crypto.randomUUID()}`,
  }));
}

function shuffled<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Shuffles the whole queue. The track at `keepIndex` (if valid) goes first so
 * it keeps playing; every other track, including ones before it, is shuffled
 * in after it.
 */
function shuffleAround(items: QueueItem[], keepIndex: number): QueueItem[] {
  if (keepIndex < 0 || keepIndex >= items.length) return shuffled(items);
  return [items[keepIndex], ...shuffled(items.filter((_, i) => i !== keepIndex))];
}

interface PlayerState {
  originalQueue: QueueItem[];
  queue: QueueItem[];
  currentIndex: number;
  isPlaying: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  volume: number;
  currentTime: number;
  duration: number;
  isQueueOpen: boolean;
  isNowPlayingOpen: boolean;
  /** Set to a position (seconds) to seek the current track; cleared once handled. */
  seekRequest: number | null;
  /**
   * Bumped whenever the current track must (re)load from the start: a new
   * track, a repeat-one loop, repeat-all on a one-song queue, or replaying
   * after the queue finished. The audio engines reload when it changes.
   */
  playToken: number;
  /**
   * True when playback stopped on its own (queue ran out, or the track failed
   * to load). The audio backend has nothing loaded then, so Play reloads it.
   */
  trackFinished: boolean;

  currentTrack: () => QueueItem | undefined;

  playQueue: (songs: SubsonicSong[], startIndex: number) => void;
  /** Turns shuffle on and plays the songs in a fully random order. */
  playShuffled: (songs: SubsonicSong[]) => void;
  addToQueue: (song: SubsonicSong) => void;
  togglePlay: () => void;
  play: () => void;
  pause: () => void;
  /** Playback stopped by itself (end of queue / load failure). */
  markStopped: () => void;
  /** Clears the queue and playback state (used on logout). */
  reset: () => void;
  next: (auto?: boolean) => void;
  prev: () => void;
  jumpTo: (queueIndex: number) => void;
  removeFromQueue: (queueId: string) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  setCurrentTime: (t: number) => void;
  setDuration: (d: number) => void;
  requestSeek: (t: number) => void;
  clearSeekRequest: () => void;
  setVolume: (v: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  toggleQueuePanel: () => void;
  toggleNowPlayingView: () => void;
  closeNowPlayingView: () => void;
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  originalQueue: [],
  queue: [],
  currentIndex: -1,
  isPlaying: false,
  shuffle: false,
  repeat: "off",
  volume: 0.8,
  currentTime: 0,
  duration: 0,
  isQueueOpen: false,
  isNowPlayingOpen: false,
  seekRequest: null,
  playToken: 0,
  trackFinished: false,

  currentTrack: () => {
    const { queue, currentIndex } = get();
    return currentIndex >= 0 ? queue[currentIndex] : undefined;
  },

  playQueue: (songs, startIndex) => {
    const original = toQueueItems(songs);
    const { shuffle, playToken } = get();
    set({
      originalQueue: original,
      queue: shuffle ? shuffleAround(original, startIndex) : original,
      currentIndex: shuffle ? 0 : startIndex,
      isPlaying: true,
      currentTime: 0,
      trackFinished: false,
      playToken: playToken + 1,
    });
  },

  playShuffled: (songs) => {
    if (songs.length === 0) return;
    const original = toQueueItems(songs);
    set({
      shuffle: true,
      originalQueue: original,
      queue: shuffled(original),
      currentIndex: 0,
      isPlaying: true,
      currentTime: 0,
      trackFinished: false,
      playToken: get().playToken + 1,
    });
  },

  addToQueue: (song) => {
    const [item] = toQueueItems([song]);
    set((s) => ({
      originalQueue: [...s.originalQueue, item],
      queue: [...s.queue, item],
    }));
  },

  togglePlay: () => {
    if (get().isPlaying) get().pause();
    else get().play();
  },
  play: () => {
    const { trackFinished, currentIndex, playToken } = get();
    if (trackFinished && currentIndex >= 0) {
      // Nothing is loaded in the backend any more; start the track again.
      set({ isPlaying: true, trackFinished: false, currentTime: 0, playToken: playToken + 1 });
      return;
    }
    set({ isPlaying: true });
  },
  pause: () => set({ isPlaying: false }),
  markStopped: () => set({ isPlaying: false, trackFinished: true }),
  reset: () =>
    set({
      originalQueue: [],
      queue: [],
      currentIndex: -1,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      seekRequest: null,
      trackFinished: false,
      isNowPlayingOpen: false,
      playToken: get().playToken + 1,
    }),

  next: (auto = false) => {
    const { queue, currentIndex, repeat, playToken } = get();
    if (queue.length === 0) return;

    if (auto && repeat === "one") {
      // The finished track is unloaded by the backend, so reload it rather
      // than seeking back to 0.
      set({ isPlaying: true, currentTime: 0, trackFinished: false, playToken: playToken + 1 });
      return;
    }

    let nextIndex = currentIndex + 1;
    if (nextIndex >= queue.length) {
      if (repeat === "all") {
        nextIndex = 0;
      } else if (auto) {
        set({ isPlaying: false, trackFinished: true });
        return;
      } else {
        return;
      }
    }
    set({
      currentIndex: nextIndex,
      isPlaying: true,
      currentTime: 0,
      trackFinished: false,
      playToken: playToken + 1,
    });
  },

  prev: () => {
    const { queue, currentIndex, repeat, playToken, trackFinished } = get();
    if (queue.length === 0) return;
    let prevIndex = currentIndex - 1;
    if (prevIndex < 0) {
      if (repeat === "all") {
        prevIndex = queue.length - 1;
      } else if (trackFinished) {
        // Track already ended and was unloaded; restart it instead of seeking.
        set({ isPlaying: true, currentTime: 0, trackFinished: false, playToken: playToken + 1 });
        return;
      } else {
        set({ seekRequest: 0 });
        return;
      }
    }
    set({
      currentIndex: prevIndex,
      isPlaying: true,
      currentTime: 0,
      trackFinished: false,
      playToken: playToken + 1,
    });
  },

  jumpTo: (queueIndex) => {
    set({
      currentIndex: queueIndex,
      isPlaying: true,
      currentTime: 0,
      trackFinished: false,
      playToken: get().playToken + 1,
    });
  },

  removeFromQueue: (queueId) => {
    const { queue, currentIndex } = get();
    const removedIndex = queue.findIndex((q) => q.queueId === queueId);
    if (removedIndex === -1) return;
    const newQueue = queue.filter((q) => q.queueId !== queueId);
    let newIndex = currentIndex;
    if (removedIndex < currentIndex) newIndex -= 1;
    else if (removedIndex === currentIndex) newIndex = Math.min(newIndex, newQueue.length - 1);
    const removedCurrent = removedIndex === currentIndex;
    set({
      queue: newQueue,
      originalQueue: get().originalQueue.filter((q) => q.queueId !== queueId),
      currentIndex: newIndex,
      ...(removedCurrent ? { trackFinished: false, currentTime: 0 } : {}),
      ...(newQueue.length === 0 ? { isPlaying: false } : {}),
    });
  },

  reorderQueue: (fromIndex, toIndex) => {
    const { queue, currentIndex } = get();
    if (
      fromIndex < 0 ||
      fromIndex >= queue.length ||
      toIndex < 0 ||
      toIndex >= queue.length ||
      fromIndex === toIndex
    )
      return;
    const newQueue = [...queue];
    const [moved] = newQueue.splice(fromIndex, 1);
    newQueue.splice(toIndex, 0, moved);

    let newIndex = currentIndex;
    if (fromIndex === currentIndex) {
      newIndex = toIndex;
    } else if (fromIndex < currentIndex && toIndex >= currentIndex) {
      newIndex -= 1;
    } else if (fromIndex > currentIndex && toIndex <= currentIndex) {
      newIndex += 1;
    }
    set({ queue: newQueue, currentIndex: newIndex });
  },

  setCurrentTime: (t) => set({ currentTime: t }),
  setDuration: (d) => set({ duration: d }),
  requestSeek: (t) => set({ seekRequest: t, currentTime: t }),
  clearSeekRequest: () => set({ seekRequest: null }),
  setVolume: (v) => set({ volume: Math.max(0, Math.min(1, v)) }),

  toggleShuffle: () => {
    const { shuffle, queue, originalQueue, currentIndex } = get();
    const current = queue[currentIndex];
    if (!shuffle) {
      // Current track stays put (moved to the front); everything else,
      // including tracks before it, is shuffled in after it.
      set({
        shuffle: true,
        queue: shuffleAround(queue, currentIndex),
        currentIndex: currentIndex >= 0 ? 0 : currentIndex,
      });
    } else {
      const restoredIndex = current
        ? originalQueue.findIndex((q) => q.queueId === current.queueId)
        : 0;
      set({
        shuffle: false,
        queue: originalQueue,
        currentIndex: restoredIndex === -1 ? 0 : restoredIndex,
      });
    }
  },

  cycleRepeat: () => {
    const order: RepeatMode[] = ["off", "all", "one"];
    const idx = order.indexOf(get().repeat);
    set({ repeat: order[(idx + 1) % order.length] });
  },

  toggleQueuePanel: () => set((s) => ({ isQueueOpen: !s.isQueueOpen })),
  toggleNowPlayingView: () => set((s) => ({ isNowPlayingOpen: !s.isNowPlayingOpen })),
  closeNowPlayingView: () => set({ isNowPlayingOpen: false }),
}));
