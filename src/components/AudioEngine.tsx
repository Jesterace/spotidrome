import { useEffect, useRef } from "react";
import { useAuthStore } from "../store/authStore";
import { usePlayerStore } from "../store/playerStore";
import { useSettingsStore } from "../store/settingsStore";
import { getDirectStreamUrl, getStreamUrl, subsonicApi } from "../api/subsonic";
import { isTauriApp } from "../utils/platformFetch";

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
  return isTauriApp() ? <NativeAudioEngine /> : <WebAudioEngine />;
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

  // Load a new track when it changes.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !credentials || !currentTrack) return;

    audio.src = getStreamUrl(credentials, currentTrack.id);
    audio.currentTime = 0;
    if (isPlaying) {
      audio.play().catch(() => {});
    }
    if (scrobbleEnabled) {
      subsonicApi.scrobble(credentials, currentTrack.id, true).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.queueId, credentials, scrobbleEnabled]);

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
