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
import { useSettingsStore } from "../store/settingsStore";
import { usePlayerPersistence } from "../hooks/usePlayerPersistence";
import { startNativePlayback } from "../native/nativePlayback";

/**
 * Owns audio playback and keeps it in sync with playerStore. Mounted once
 * near the root; renders nothing visible.
 *
 * In the Tauri desktop build this drives one persistent mpv process via IPC
 * (src/native/nativePlayback.ts) instead of the WebView's HTML5 <audio> element — WebKit's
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
  useEffect(() => startNativePlayback(), []);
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
