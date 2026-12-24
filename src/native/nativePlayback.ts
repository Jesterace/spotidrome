import { getDirectStreamUrl } from "../api/subsonic";
import { useAuthStore } from "../store/authStore";
import { useEqStore } from "../store/eqStore";
import { useOfflineStore, type OfflineTrack } from "../store/offlineStore";
import { autoNextIndex, usePlayerStore, type QueueItem } from "../store/playerStore";
import { useSettingsStore } from "../store/settingsStore";

type PlayerState = ReturnType<typeof usePlayerStore.getState>;

/** A song handed to mpv, and what it was loaded from. */
interface Loaded {
  /** Unique per load; mpv events carry it back. */
  key: number;
  queueId: string;
  /** The download it plays from; undefined when streaming. */
  download: OfflineTrack | undefined;
  url: string;
}

interface KeyedEvent {
  key: number | null;
}

// Never reset, so events from before a remount can't match a later load.
let lastKey = 0;

/**
 * Drives mpv (src-tauri/src/audio.rs) from playerStore, and playerStore from
 * mpv's events. Returns a function that stops playback and detaches.
 *
 * Two songs are given to mpv: the current one, and the one that follows by
 * itself. mpv moves from one to the other without a gap and reports it
 * ("started"); the store then catches up without loading anything. Whenever
 * something changes what comes next (queue, shuffle, repeat, downloads), the
 * second one is replaced.
 */
export function startNativePlayback(): () => void {
  let disposed = false;
  let current: Loaded | null = null;
  let next: Loaded | null = null;
  /** Every song lined up after `current` so far, including replaced ones. */
  let linedUp = new Set<number>();
  /** True while the store catches up with a song mpv already moved on to. */
  let catchingUp = false;
  /** Guards against skipping forever when nothing is playable. */
  let consecutiveFailures = 0;
  /** Downloads that turned out to be unplayable; streamed instead. */
  const broken = new WeakSet<OfflineTrack>();

  // Commands go out strictly one after another, in order.
  const core = import("@tauri-apps/api/core");
  let commands: Promise<unknown> = Promise.resolve();
  const send = (cmd: string, args?: Record<string, unknown>) => {
    commands = commands
      .then(async () => {
        // Nothing may start before we can hear about it.
        await listeners;
        return (await core).invoke(cmd, args);
      })
      .catch((err) => console.error(`${cmd} failed:`, err));
    return commands;
  };

  const trackOf = (s: PlayerState): QueueItem | undefined =>
    s.currentIndex >= 0 ? s.queue[s.currentIndex] : undefined;

  /** Where a song would be loaded from right now. */
  function sourceOf(track: QueueItem): Omit<Loaded, "key"> | null {
    const credentials = useAuthStore.getState().credentials;
    if (!credentials) return null;
    const saved = useOfflineStore.getState().tracks[track.id];
    const usable = saved?.status === "downloaded" && saved.path && !broken.has(saved);
    return {
      queueId: track.queueId,
      download: usable ? saved : undefined,
      url: getDirectStreamUrl(credentials, track.id),
    };
  }

  const sourceArgs = (song: Loaded) => ({
    key: song.key,
    // Rust falls back to the URL by itself if the file is gone.
    path: song.download?.path ?? null,
    url: song.url,
  });

  /** Loads the store's current song from the start, replacing everything. */
  function load() {
    const state = usePlayerStore.getState();
    const track = trackOf(state);
    const source = track && sourceOf(track);
    if (!source) return;
    const song: Loaded = { key: ++lastKey, ...source };
    current = song;
    next = null;
    linedUp = new Set();
    send("audio_play", sourceArgs(song));
    // A restarted mpv has forgotten both of these.
    send("audio_set_volume", { level: state.volume });
    send(state.isPlaying ? "audio_resume" : "audio_pause");
    // Not from inside the store's own update; still before any mpv event.
    queueMicrotask(() => {
      if (current === song) usePlayerStore.getState().setDuration(0);
    });
    lineUpNext();
  }

  /** Makes sure mpv has the right song lined up (or none). */
  function lineUpNext() {
    const state = usePlayerStore.getState();
    const index = current && !state.trackFinished ? autoNextIndex(state) : null;
    const wanted = index === null ? null : sourceOf(state.queue[index]);
    if (
      wanted?.queueId === next?.queueId &&
      wanted?.download === next?.download &&
      wanted?.url === next?.url
    ) {
      return;
    }
    next = wanted && { key: ++lastKey, ...wanted };
    if (next) linedUp.add(next.key);
    send("audio_set_next", next ? sourceArgs(next) : {});
  }

  function unload() {
    current = null;
    next = null;
    linedUp = new Set();
    send("audio_stop");
  }

  // ---- mpv -> store ----

  function onStarted({ key }: KeyedEvent) {
    if (key === null || !linedUp.has(key)) return;
    const song = next;
    const wasPlaying = usePlayerStore.getState().isPlaying;
    if (song?.key !== key) {
      // mpv moved on just before hearing that something else comes next.
      unload();
      usePlayerStore.getState().next(true);
      return;
    }

    current = song;
    next = null;
    linedUp = new Set();
    catchingUp = true;
    try {
      usePlayerStore.getState().next(true);
    } finally {
      catchingUp = false;
    }
    usePlayerStore.getState().setDuration(0);
    // Pause was pressed at the very moment the song changed.
    if (!wasPlaying) usePlayerStore.getState().pause();
    lineUpNext();
  }

  function onDuration({ key, value }: KeyedEvent & { value: number }) {
    if (key !== current?.key) return;
    const store = usePlayerStore.getState();
    store.setDuration(value);
    if (value <= 0) return;
    consecutiveFailures = 0;
    // The song has loaded: jump to a restored/pre-chosen position.
    const resumeAt = store.consumeResume();
    if (resumeAt !== null) store.requestSeek(Math.min(resumeAt, value));
  }

  function onLoadFailed({ key, message }: KeyedEvent & { message: string }) {
    if (!current || key !== current.key) return;
    console.error("Track failed to load:", message);
    if (current.download) {
      // The downloaded copy is damaged; stream the song instead.
      broken.add(current.download);
      load();
      return;
    }
    const store = usePlayerStore.getState();
    consecutiveFailures += 1;
    // Repeat-one would retry the URL that just failed, and skipping past
    // several failures in a row means nothing is playable: stop instead of
    // spinning through the queue.
    if (store.repeat === "one" || consecutiveFailures >= Math.min(store.queue.length, 5)) {
      unload();
      // Play retries the track (nothing is loaded now).
      store.markStopped();
    } else {
      store.next(true);
    }
  }

  function onEnded({ key }: KeyedEvent) {
    if (!current || key !== current.key) return;
    current = null;
    next = null;
    linedUp = new Set();
    usePlayerStore.getState().next(true);
  }

  const listeners = import("@tauri-apps/api/event").then(({ listen }) => {
    const on = <T>(name: string, handler: (payload: T) => void) =>
      listen<T>(name, (e) => {
        if (!disposed) handler(e.payload);
      });
    return Promise.all([
      on("audio://started", onStarted),
      on<KeyedEvent & { value: number }>("audio://position", ({ key, value }) => {
        if (key === current?.key) usePlayerStore.getState().setCurrentTime(value);
      }),
      on("audio://duration", onDuration),
      on("audio://load-failed", onLoadFailed),
      on("audio://ended", onEnded),
      on("audio://error", (message) => console.error("Audio backend error:", message)),
    ]);
  });

  // ---- store -> mpv ----

  function onPlayerChange(state: PlayerState, prev: PlayerState) {
    const track = trackOf(state);
    const prevTrack = trackOf(prev);

    if (!track) {
      // Queue cleared (e.g. logout).
      if (prevTrack) unload();
    } else if (track.queueId !== prevTrack?.queueId || state.playToken !== prev.playToken) {
      // A restored queue (or a finished one) stays unloaded until Play.
      if (!catchingUp && !state.trackFinished) load();
    } else if (state.isPlaying !== prev.isPlaying) {
      send(state.isPlaying ? "audio_resume" : "audio_pause");
    }

    if (
      !catchingUp &&
      (state.queue !== prev.queue ||
        state.currentIndex !== prev.currentIndex ||
        state.repeat !== prev.repeat ||
        state.trackFinished !== prev.trackFinished)
    ) {
      lineUpNext();
    }

    if (state.volume !== prev.volume) send("audio_set_volume", { level: state.volume });

    // Seek bar, restart-on-prev, resume.
    if (state.seekRequest !== null && state.seekRequest !== prev.seekRequest) {
      const seconds = state.seekRequest;
      send("audio_seek", { seconds }).then(() => {
        if (usePlayerStore.getState().seekRequest === seconds) {
          usePlayerStore.getState().clearSeekRequest();
        }
      });
    }
  }

  // Equalizer and ReplayGain: Rust remembers them and re-applies them if mpv
  // has to be restarted.
  const sendEqualizer = () => {
    const { enabled, gains } = useEqStore.getState();
    send("audio_set_equalizer", { enabled, gains });
  };
  const sendReplayGain = () =>
    send("audio_set_replaygain", { mode: useSettingsStore.getState().replayGain });

  sendEqualizer();
  sendReplayGain();
  send("audio_set_volume", { level: usePlayerStore.getState().volume });
  if (!usePlayerStore.getState().trackFinished) load();

  const unsubscribes = [
    usePlayerStore.subscribe(onPlayerChange),
    useEqStore.subscribe((s, prev) => {
      if (s.enabled !== prev.enabled || s.gains !== prev.gains) sendEqualizer();
    }),
    useSettingsStore.subscribe((s, prev) => {
      if (s.replayGain !== prev.replayGain) sendReplayGain();
    }),
    useOfflineStore.subscribe((s, prev) => {
      if (s.tracks !== prev.tracks) lineUpNext();
    }),
    useAuthStore.subscribe((s, prev) => {
      if (s.credentials !== prev.credentials && !usePlayerStore.getState().trackFinished) load();
    }),
  ];

  return () => {
    disposed = true;
    unsubscribes.forEach((unsubscribe) => unsubscribe());
    listeners.then((fns) => fns.forEach((unlisten) => unlisten())).catch(() => {});
    send("audio_stop");
  };
}
