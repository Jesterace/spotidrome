import { useEffect, useRef } from "react";
import { useAuthStore } from "../store/authStore";
import { usePlayerStore } from "../store/playerStore";
import { useSettingsStore } from "../store/settingsStore";
import { getDirectStreamUrl, getStreamUrl, subsonicApi } from "../api/subsonic";
import { isTauriApp } from "../utils/platformFetch";
import { useOfflineStore } from "../store/offlineStore";
import {
  getAndroidPlayerState,
  configureAndroid,
  loadAndroidTrack,
  pauseAndroid,
  playAndroid,
  seekAndroid,
  setAndroidVolume,
} from "../native/nativePlayer";

/**
 * Owns audio playback and keeps it in sync with playerStore. Mounted once
 * near the root; renders nothing visible.
 *
 * In the Tauri desktop build this drives one persistent mpv process via IPC
 * instead of the WebView's HTML5 <audio> element — WebKit's
 * GStreamer media pipeline buffers several seconds of each track to disk
 * before starting playback, and that threshold isn't configurable from the
 * outside. mpv streams and decodes the track with its own bounded cache, so
 * playback does not wait for the complete file. In a regular browser (dev
 * server, or a non-Tauri deployment) there's no such backend to talk to, so it
 * falls back to the standard <audio> element.
 */
export default function AudioEngine() {
  // Android playback and queue advancement belong to the native service.
  const isAndroid = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
  if (isTauriApp() && isAndroid) return <AndroidAudioEngine />;
  return isTauriApp() ? <NativeAudioEngine /> : <WebAudioEngine />;
}

function AndroidAudioEngine() {
  const credentials = useAuthStore((s) => s.credentials);
  const currentTrack = usePlayerStore((s) => s.queue[s.currentIndex]);
  const scrobbleEnabled = useSettingsStore((s) => s.scrobbleEnabled);
  useEffect(() => {
    if (credentials && currentTrack && scrobbleEnabled) subsonicApi.scrobble(credentials, currentTrack.id, true).catch(() => {});
  }, [credentials, currentTrack, scrobbleEnabled]);
  const bluetoothAutoResume = useSettingsStore((s) => s.bluetoothAutoResume);
  useEffect(() => { configureAndroid(bluetoothAutoResume).catch(console.error); }, [bluetoothAutoResume]);

  useEffect(() => {
    if (!credentials) return;
    let syncing = false;
    let disposed = false;
    let pending = 0;
    let polling = false;
    let revision = 0;
    let commands = Promise.resolve();
    const enqueue = (action: () => Promise<unknown>) => {
      pending++;
      revision++;
      commands = commands.then(async () => { if (!disposed) await action(); })
        .catch((error) => {
          console.error("Android playback command failed", error);
          syncing = true;
          usePlayerStore.setState({ isPlaying: false });
          syncing = false;
        }).finally(() => { pending--; });
    };
    const load = (state: ReturnType<typeof usePlayerStore.getState>, keepPosition: boolean) => {
      enqueue(async () => {
      const tracks = await Promise.all(state.queue.map(async (song) => {
        const local = await useOfflineStore.getState().localPath(song.id);
        return {
          id: song.queueId,
          url: local ?? getDirectStreamUrl(credentials, song.id),
          title: song.title, artist: song.artist ?? "", album: song.album ?? "",
        };
      }));
      if (disposed) return;
      await loadAndroidTrack({ tracks, startIndex: Math.max(0, state.currentIndex),
        positionSeconds: keepPosition ? state.currentTime : 0,
        playWhenReady: state.isPlaying, repeat: state.repeat });
      if (tracks.length) await setAndroidVolume(state.volume);
      });
    };
    const initial = usePlayerStore.getState();
    if (initial.queue.length) load(initial, true);
    const unsubscribe = usePlayerStore.subscribe((state, previous) => {
      if (syncing) return;
      if (state.queue !== previous.queue || state.currentIndex !== previous.currentIndex || state.repeat !== previous.repeat) {
        load(state, state.queue[state.currentIndex]?.queueId === previous.queue[previous.currentIndex]?.queueId);
      } else if (state.isPlaying !== previous.isPlaying) {
        enqueue(() => state.isPlaying ? playAndroid() : pauseAndroid());
      }
      if (state.volume !== previous.volume) enqueue(() => setAndroidVolume(state.volume));
      if (state.seekRequest !== null && state.seekRequest !== previous.seekRequest) {
        const seconds = state.seekRequest;
        enqueue(() => seekAndroid(seconds));
        state.clearSeekRequest();
      }
    });
    const timer = window.setInterval(async () => {
      if (pending || polling || !usePlayerStore.getState().queue.length) return;
      polling = true;
      const requestRevision = revision;
      try {
        const state = await getAndroidPlayerState();
        if (disposed || pending || requestRevision !== revision) return;
        const store = usePlayerStore.getState();
        const index = store.queue.findIndex((song) => song.queueId === state.mediaId);
        if (index < 0) return;
        syncing = true;
        usePlayerStore.setState({ currentIndex: index, isPlaying: state.playWhenReady,
          currentTime: state.positionSeconds, duration: state.durationSeconds });
        syncing = false;
      } catch { /* A transient controller disconnect is retried next tick. */ }
      finally { polling = false; }
    }, 500);
    return () => { disposed = true; unsubscribe(); window.clearInterval(timer); };
  }, [credentials]);
  return null;
}

function NativeAudioEngine() {
  const credentials = useAuthStore((s) => s.credentials);
  // Guards against skipping forever when every track fails (dead server,
  // missing mpv). Reset whenever a track actually loads.
  const consecutiveLoadFailures = useRef(0);

  const currentTrack = usePlayerStore((s) =>
    s.currentIndex >= 0 ? s.queue[s.currentIndex] : undefined,
  );
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const volume = usePlayerStore((s) => s.volume);
  const seekRequest = usePlayerStore((s) => s.seekRequest);
  const setCurrentTime = usePlayerStore((s) => s.setCurrentTime);
  const setDuration = usePlayerStore((s) => s.setDuration);
  const clearSeekRequest = usePlayerStore((s) => s.clearSeekRequest);
  const scrobbleEnabled = useSettingsStore((s) => s.scrobbleEnabled);

  // Listen for events from the Rust audio thread once on mount.
  useEffect(() => {
    const unlistenPromises = Promise.all([
      import("@tauri-apps/api/event").then(({ listen }) =>
        listen<number>("audio://position", (e) => {
          usePlayerStore.getState().setCurrentTime(e.payload);
        }),
      ),
      import("@tauri-apps/api/event").then(({ listen }) =>
        listen<number>("audio://duration", (e) => {
          if (e.payload > 0) consecutiveLoadFailures.current = 0;
          usePlayerStore.getState().setDuration(e.payload);
        }),
      ),
      import("@tauri-apps/api/event").then(({ listen }) =>
        listen<string>("audio://load-failed", (e) => {
          console.error("Track failed to load:", e.payload);
          const store = usePlayerStore.getState();
          consecutiveLoadFailures.current += 1;
          // Repeat-one would retry the URL that just failed, and skipping
          // past several failures in a row means nothing is playable —
          // stop instead of spinning through the queue.
          if (
            store.repeat === "one" ||
            consecutiveLoadFailures.current >= Math.min(store.queue.length, 5)
          ) {
            store.pause();
          } else {
            store.next(true);
          }
        }),
      ),
      import("@tauri-apps/api/event").then(({ listen }) =>
        listen("audio://ended", () => {
          usePlayerStore.getState().next(true);
        }),
      ),
      import("@tauri-apps/api/event").then(({ listen }) =>
        listen<string>("audio://error", (e) => {
          console.error("Audio backend error:", e.payload);
        }),
      ),
    ]);

    return () => {
      unlistenPromises.then((fns) => fns.forEach((unlisten) => unlisten()));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load a new track when it changes.
  useEffect(() => {
    if (!credentials || !currentTrack) return;

    (async () => {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("audio_play", {
        url: getDirectStreamUrl(credentials, currentTrack.id),
      });
      await invoke("audio_set_volume", { level: volume });
      setDuration(0);
      setCurrentTime(0);
    })();

    if (scrobbleEnabled) {
      subsonicApi.scrobble(credentials, currentTrack.id, true).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.queueId, credentials, scrobbleEnabled]);

  // Play / pause without reloading the track.
  useEffect(() => {
    if (!currentTrack) return;
    (async () => {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke(isPlaying ? "audio_resume" : "audio_pause");
    })();
  }, [isPlaying, currentTrack]);

  // Volume.
  useEffect(() => {
    (async () => {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("audio_set_volume", { level: volume });
    })();
  }, [volume]);

  // External seek requests (seek bar, restart-on-prev, repeat-one loop).
  useEffect(() => {
    if (seekRequest === null) return;
    (async () => {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("audio_seek", { seconds: seekRequest });
      clearSeekRequest();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seekRequest]);

  return null;
}

function WebAudioEngine() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const credentials = useAuthStore((s) => s.credentials);

  const currentTrack = usePlayerStore((s) =>
    s.currentIndex >= 0 ? s.queue[s.currentIndex] : undefined,
  );
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const volume = usePlayerStore((s) => s.volume);
  const seekRequest = usePlayerStore((s) => s.seekRequest);
  const setCurrentTime = usePlayerStore((s) => s.setCurrentTime);
  const setDuration = usePlayerStore((s) => s.setDuration);
  const clearSeekRequest = usePlayerStore((s) => s.clearSeekRequest);
  const next = usePlayerStore((s) => s.next);
  const scrobbleEnabled = useSettingsStore((s) => s.scrobbleEnabled);
  const offlineTracks = useOfflineStore((s) => s.tracks);
  const playbackUrl = useOfflineStore((s) => s.playbackUrl);

  // Load a new track when it changes.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !credentials || !currentTrack) return;

    audio.src = playbackUrl(currentTrack.id) ?? getStreamUrl(credentials, currentTrack.id);
    audio.currentTime = 0;
    if (isPlaying) {
      audio.play().catch(() => {});
    }
    if (scrobbleEnabled) {
      subsonicApi.scrobble(credentials, currentTrack.id, true).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.queueId, credentials, scrobbleEnabled, offlineTracks, playbackUrl]);

  // Play / pause without reloading the track.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    if (isPlaying) {
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [isPlaying, currentTrack]);

  // Volume.
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  // External seek requests (seek bar, restart-on-prev, repeat-one loop).
  useEffect(() => {
    const audio = audioRef.current;
    if (audio && seekRequest !== null) {
      audio.currentTime = seekRequest;
      if (isPlaying) audio.play().catch(() => {});
      clearSeekRequest();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seekRequest]);

  return (
    <audio
      ref={audioRef}
      onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
      onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
      onEnded={() => next(true)}
      preload="auto"
    />
  );
}
