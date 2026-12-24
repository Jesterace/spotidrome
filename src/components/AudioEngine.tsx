import { useEffect, useRef } from "react";
import { useAuthStore } from "../store/authStore";
import { usePlayerStore } from "../store/playerStore";
import { getStreamUrl } from "../api/subsonic";
import { isTauriApp } from "../utils/platformFetch";
import { useScrobbler } from "../hooks/useScrobbler";
import { useMediaControls } from "../hooks/useMediaControls";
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
  useMediaControls();
  usePlayerPersistence();
  return isTauriApp() ? <NativeAudioEngine /> : <WebAudioEngine />;
}

function NativeAudioEngine() {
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
  const playToken = usePlayerStore((s) => s.playToken);
  const hasTrack = currentTrack !== undefined;
  const hadTrack = useRef(false);

  // Load a new track when it changes, or reload it when playToken is bumped.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !credentials || !currentTrack) return;
    if (usePlayerStore.getState().trackFinished) return;

    audio.src = getStreamUrl(credentials, currentTrack.id);
    audio.currentTime = 0;
    if (isPlaying) {
      audio.play().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.queueId, playToken, credentials]);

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
