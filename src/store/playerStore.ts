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

function shuffleFrom(items: QueueItem[], fromIndex: number): QueueItem[] {
  const head = items.slice(0, fromIndex + 1);
  const tail = items.slice(fromIndex + 1);
  for (let i = tail.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [tail[i], tail[j]] = [tail[j], tail[i]];
  }
  return [...head, ...tail];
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
  /** Bumped whenever the current track should (re)load from the top, e.g. repeat-one loop. */
  seekRequest: number | null;

  currentTrack: () => QueueItem | undefined;

  playQueue: (songs: SubsonicSong[], startIndex: number) => void;
  addToQueue: (song: SubsonicSong) => void;
  togglePlay: () => void;
  play: () => void;
  pause: () => void;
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

  currentTrack: () => {
    const { queue, currentIndex } = get();
    return currentIndex >= 0 ? queue[currentIndex] : undefined;
  },

  playQueue: (songs, startIndex) => {
    const original = toQueueItems(songs);
    const { shuffle } = get();
    const queue = shuffle ? shuffleFrom(original, startIndex) : original;
    set({
      originalQueue: original,
      queue,
      currentIndex: startIndex,
      isPlaying: true,
      currentTime: 0,
    });
  },

  addToQueue: (song) => {
    const [item] = toQueueItems([song]);
    set((s) => ({
      originalQueue: [...s.originalQueue, item],
      queue: [...s.queue, item],
    }));
  },

  togglePlay: () => set((s) => ({ isPlaying: !s.isPlaying })),
  play: () => set({ isPlaying: true }),
  pause: () => set({ isPlaying: false }),

  next: (auto = false) => {
    const { queue, currentIndex, repeat } = get();
    if (queue.length === 0) return;

    if (auto && repeat === "one") {
      set({ seekRequest: 0 });
      return;
    }

    let nextIndex = currentIndex + 1;
    if (nextIndex >= queue.length) {
      if (repeat === "all") {
        nextIndex = 0;
      } else if (auto) {
        set({ isPlaying: false });
        return;
      } else {
        return;
      }
    }
    set({ currentIndex: nextIndex, isPlaying: true, currentTime: 0 });
  },

  prev: () => {
    const { queue, currentIndex, repeat } = get();
    if (queue.length === 0) return;
    let prevIndex = currentIndex - 1;
    if (prevIndex < 0) {
      if (repeat === "all") {
        prevIndex = queue.length - 1;
      } else {
        set({ seekRequest: 0 });
        return;
      }
    }
    set({ currentIndex: prevIndex, isPlaying: true, currentTime: 0 });
  },

  jumpTo: (queueIndex) => {
    set({ currentIndex: queueIndex, isPlaying: true, currentTime: 0 });
  },

  removeFromQueue: (queueId) => {
    const { queue, currentIndex } = get();
    const removedIndex = queue.findIndex((q) => q.queueId === queueId);
    if (removedIndex === -1) return;
    const newQueue = queue.filter((q) => q.queueId !== queueId);
    let newIndex = currentIndex;
    if (removedIndex < currentIndex) newIndex -= 1;
    else if (removedIndex === currentIndex) newIndex = Math.min(newIndex, newQueue.length - 1);
    set({
      queue: newQueue,
      originalQueue: get().originalQueue.filter((q) => q.queueId !== queueId),
      currentIndex: newIndex,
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
      const idx = currentIndex >= 0 ? currentIndex : 0;
      set({ shuffle: true, queue: shuffleFrom(queue, idx) });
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
