import { useEffect, useRef } from "react";
import { useAuthStore } from "../store/authStore";
import { usePlayerStore } from "../store/playerStore";
import { getDirectStreamUrl, getStreamUrl } from "../api/subsonic";
import { isAndroidTauriApp, isTauriApp } from "../utils/platformFetch";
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
import { useScrobbler } from "../hooks/useScrobbler";
import { useMediaControls } from "../hooks/useMediaControls";
import { useEqStore } from "../store/eqStore";
import { useSettingsStore } from "../store/settingsStore";
import { usePlayerPersistence } from "../hooks/usePlayerPersistence";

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
  useScrobbler();
  usePlayerPersistence();
  // Android playback and queue advancement belong to the native service.
  if (isAndroidTauriApp()) return <AndroidAudioEngine />;
  return isTauriApp() ? <NativeAudioEngine /> : <WebAudioEngine />;
}

function AndroidAudioEngine() {
  const credentials = useAuthStore((s) => s.credentials);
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
        await loadAndroidTrack({
          tracks,
          startIndex: Math.max(0, state.currentIndex),
          positionSeconds: keepPosition ? state.currentTime : 0,
          playWhenReady: state.isPlaying,
          repeat: state.repeat,
        });
        if (disposed || !tracks.length) return;
        const current = usePlayerStore.getState();
        if (state.resumeAt !== null && current.playToken === state.playToken && current.resumeAt === state.resumeAt) {
          current.consumeResume();
        }
        await setAndroidVolume(state.volume);
      });
    };
    const initial = usePlayerStore.getState();
    if (initial.queue.length && !initial.trackFinished) load(initial, true);
    const unsubscribe = usePlayerStore.subscribe((state, previous) => {
      if (syncing) return;
      const reloaded = state.playToken !== previous.playToken;
      if (
        reloaded || state.queue !== previous.queue ||
        state.currentIndex !== previous.currentIndex || state.repeat !== previous.repeat
      ) {
        if (!state.trackFinished || !state.queue.length) {
          const sameTrack = state.queue[state.currentIndex]?.queueId === previous.queue[previous.currentIndex]?.queueId;
          load(state, reloaded || sameTrack);
        }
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
  useMediaControls();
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
  const playToken = usePlayerStore((s) => s.playToken);
  const hasTrack = currentTrack !== undefined;
  const hadTrack = useRef(false);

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
          const store = usePlayerStore.getState();
          store.setDuration(e.payload);
          if (e.payload > 0) {
            consecutiveLoadFailures.current = 0;
            // Track has loaded: jump to a restored/pre-chosen position.
            const resumeAt = store.consumeResume();
            if (resumeAt !== null) store.requestSeek(Math.min(resumeAt, e.payload));
          }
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
            // Stop, but let Play retry the track (nothing is loaded now).
            store.markStopped();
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

  // Load a new track when it changes, or reload it when playToken is bumped
  // (repeat-one loop, replay after the queue finished).
  useEffect(() => {
    if (!credentials || !currentTrack) return;
    // A restored queue (or a finished one) stays unloaded until Play.
    if (usePlayerStore.getState().trackFinished) return;

    (async () => {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("audio_play", {
        url: getDirectStreamUrl(credentials, currentTrack.id),
      });
      await invoke("audio_set_volume", { level: usePlayerStore.getState().volume });
      setDuration(0);
      setCurrentTime(0);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.queueId, playToken, credentials]);

  // Play / pause without reloading the track. Re-applied after every reload.
  useEffect(() => {
    if (!currentTrack) return;
    (async () => {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke(isPlaying ? "audio_resume" : "audio_pause");
    })();
  }, [isPlaying, currentTrack, playToken]);

  // Equalizer: applied at startup and whenever it changes. Rust remembers it
  // and re-applies it if mpv has to be restarted.
  const eqEnabled = useEqStore((s) => s.enabled);
  const eqGains = useEqStore((s) => s.gains);
  useEffect(() => {
    import("@tauri-apps/api/core").then(({ invoke }) =>
      invoke("audio_set_equalizer", { enabled: eqEnabled, gains: eqGains }),
    );
  }, [eqEnabled, eqGains]);

  // ReplayGain mode: applied at startup and whenever the setting changes.
  const replayGain = useSettingsStore((s) => s.replayGain);
  useEffect(() => {
    import("@tauri-apps/api/core").then(({ invoke }) =>
      invoke("audio_set_replaygain", { mode: replayGain }),
    );
  }, [replayGain]);

  // Stop mpv when the queue is cleared (e.g. logout) ...
  useEffect(() => {
    if (hadTrack.current && !hasTrack) {
      import("@tauri-apps/api/core").then(({ invoke }) => invoke("audio_stop"));
    }
    hadTrack.current = hasTrack;
  }, [hasTrack]);

  // ... and whenever the player itself goes away.
  useEffect(() => {
    return () => {
      import("@tauri-apps/api/core").then(({ invoke }) => invoke("audio_stop"));
    };
  }, []);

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
  const offlineTracks = useOfflineStore((s) => s.tracks);
  const playbackUrl = useOfflineStore((s) => s.playbackUrl);
  const playToken = usePlayerStore((s) => s.playToken);
  const hasTrack = currentTrack !== undefined;
  const hadTrack = useRef(false);

  // Load a new track when it changes, or reload it when playToken is bumped.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !credentials || !currentTrack) return;
    if (usePlayerStore.getState().trackFinished) return;

    audio.src = playbackUrl(currentTrack.id) ?? getStreamUrl(credentials, currentTrack.id);
    audio.currentTime = 0;
    if (isPlaying) {
      audio.play().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.queueId, playToken, credentials, offlineTracks, playbackUrl]);

  // Stop and unload when the queue is cleared (e.g. logout).
  useEffect(() => {
    const audio = audioRef.current;
    if (audio && hadTrack.current && !hasTrack) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    hadTrack.current = hasTrack;
  }, [hasTrack]);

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
      onLoadedMetadata={(e) => {
        const duration = e.currentTarget.duration || 0;
        setDuration(duration);
        const resumeAt = usePlayerStore.getState().consumeResume();
        if (resumeAt !== null) usePlayerStore.getState().requestSeek(Math.min(resumeAt, duration || resumeAt));
      }}
      onEnded={() => next(true)}
      preload="auto"
    />
  );
}
