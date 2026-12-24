import { create } from "zustand";
import type { SubsonicSong } from "../types/subsonic";
import { loadSavedPlayer } from "./playerPersistence";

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

/**
 * Index of the song that plays by itself once the current one ends, or null
 * if playback stops there. The desktop app gives this song to mpv in advance
 * so there's no gap, so it must always agree with `next(true)`.
 */
export function autoNextIndex(
  s: Pick<PlayerState, "queue" | "currentIndex" | "repeat">,
): number | null {
  if (s.queue.length === 0 || s.currentIndex < 0) return null;
  if (s.repeat === "one") return s.currentIndex;
  if (s.currentIndex + 1 < s.queue.length) return s.currentIndex + 1;
  return s.repeat === "all" ? 0 : null;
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
  /**
   * Position to jump to once the current track has loaded: set when the app
   * restores a saved queue, or when you seek before pressing Play.
   */
  resumeAt: number | null;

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
  /** Returns the pending resume position (if any) and clears it. */
  consumeResume: () => number | null;
  setVolume: (v: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  toggleQueuePanel: () => void;
  toggleNowPlayingView: () => void;
  closeNowPlayingView: () => void;
}

// Last session's queue, restored paused at the saved position. Marking it
// trackFinished means nothing loads until Play is pressed.
const saved = loadSavedPlayer();
const savedTrack = saved && saved.currentIndex >= 0 ? saved.queue[saved.currentIndex] : undefined;

export const usePlayerStore = create<PlayerState>((set, get) => ({
  originalQueue: saved?.originalQueue ?? [],
  queue: saved?.queue ?? [],
  currentIndex: saved?.currentIndex ?? -1,
  isPlaying: false,
  shuffle: saved?.shuffle ?? false,
  repeat: saved?.repeat ?? "off",
  volume: saved?.volume ?? 0.8,
  currentTime: savedTrack ? saved!.position : 0,
  duration: savedTrack?.duration ?? 0,
  isQueueOpen: false,
  isNowPlayingOpen: false,
  seekRequest: null,
  playToken: 0,
  trackFinished: savedTrack !== undefined,
  resumeAt: savedTrack && saved!.position > 0 ? saved!.position : null,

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
      resumeAt: null,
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
      resumeAt: null,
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
    const { trackFinished, currentIndex, playToken, resumeAt } = get();
    if (trackFinished && currentIndex >= 0) {
      // Nothing is loaded in the backend; (re)load the track. The audio
      // engine jumps to resumeAt, if set, once it has loaded.
      set({
        isPlaying: true,
        trackFinished: false,
        currentTime: resumeAt ?? 0,
        playToken: playToken + 1,
      });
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
      resumeAt: null,
      isNowPlayingOpen: false,
      playToken: get().playToken + 1,
    }),

  next: (auto = false) => {
    const { queue, currentIndex, repeat, playToken } = get();
    if (queue.length === 0) return;

    if (auto && repeat === "one") {
      // The finished track is unloaded by the backend, so reload it rather
      // than seeking back to 0.
      set({
        isPlaying: true,
        currentTime: 0,
        trackFinished: false,
        resumeAt: null,
        playToken: playToken + 1,
      });
      return;
    }

    // Skipping by hand moves on even when repeating one song.
    const nextIndex = autoNextIndex({ queue, currentIndex, repeat: repeat === "one" ? "off" : repeat });
    if (nextIndex === null) {
      if (auto) set({ isPlaying: false, trackFinished: true });
      return;
    }
    set({
      currentIndex: nextIndex,
      isPlaying: true,
      currentTime: 0,
      trackFinished: false,
      resumeAt: null,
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
        // Track isn't loaded (ended, or restored); start it from the top.
        set({
          isPlaying: true,
          currentTime: 0,
          trackFinished: false,
          resumeAt: null,
          playToken: playToken + 1,
        });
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
      resumeAt: null,
      playToken: playToken + 1,
    });
  },

  jumpTo: (queueIndex) => {
    set({
      currentIndex: queueIndex,
      isPlaying: true,
      currentTime: 0,
      trackFinished: false,
      resumeAt: null,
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
      ...(removedCurrent ? { trackFinished: false, currentTime: 0, resumeAt: null } : {}),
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
  requestSeek: (t) => {
    const { trackFinished, currentIndex } = get();
    if (trackFinished && currentIndex >= 0) {
      // Nothing loaded to seek in; remember it and start there on Play.
      set({ resumeAt: t, currentTime: t });
      return;
    }
    set({ seekRequest: t, currentTime: t });
  },
  clearSeekRequest: () => set({ seekRequest: null }),
  consumeResume: () => {
    const { resumeAt } = get();
    if (resumeAt !== null) set({ resumeAt: null });
    return resumeAt;
  },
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
