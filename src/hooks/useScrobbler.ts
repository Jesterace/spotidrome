import { useEffect } from "react";
import { subsonicApi } from "../api/subsonic";
import { useAuthStore } from "../store/authStore";
import { usePlayerStore } from "../store/playerStore";
import { useSettingsStore } from "../store/settingsStore";

/** Longest listen ever required before a play counts (4 minutes). */
const MAX_THRESHOLD_SEC = 240;
/** Position jumps bigger than this are seeks, not listening time. */
const MAX_TICK_SEC = 2;

/**
 * Reports plays to Navidrome the standard way:
 * - "now playing" once the track actually starts producing audio, and
 * - a counted play only after half the track (or 4 minutes, whichever comes
 *   first) has really been listened to.
 *
 * Listening time is accumulated from small forward steps of the playback
 * position, so seeking ahead, skipping early, or a track that fails to load
 * never counts as a play. Each play of a track (including every repeat-one
 * loop) is tracked separately via the player's playToken.
 */
export function useScrobbler() {
  useEffect(() => {
    let playKey: string | null = null;
    let listened = 0;
    let lastPosition: number | null = null;
    let nowPlayingSent = false;
    let submitted = false;

    return usePlayerStore.subscribe((state) => {
      const track = state.currentIndex >= 0 ? state.queue[state.currentIndex] : undefined;
      const key = track ? `${track.queueId}:${state.playToken}` : null;
      if (key !== playKey) {
        playKey = key;
        listened = 0;
        lastPosition = null;
        nowPlayingSent = false;
        submitted = false;
      }
      if (!track) return;

      const position = state.currentTime;
      if (lastPosition !== null && state.isPlaying) {
        const delta = position - lastPosition;
        if (delta > 0 && delta <= MAX_TICK_SEC) listened += delta;
      }
      lastPosition = position;

      if (listened <= 0) return;
      const credentials = useAuthStore.getState().credentials;
      if (!credentials || !useSettingsStore.getState().scrobbleEnabled) return;

      if (!nowPlayingSent) {
        nowPlayingSent = true;
        subsonicApi.scrobble(credentials, track.id, false).catch(() => {});
      }

      const duration = track.duration || state.duration;
      const threshold = duration > 0 ? Math.min(duration / 2, MAX_THRESHOLD_SEC) : MAX_THRESHOLD_SEC;
      if (!submitted && listened >= threshold) {
        submitted = true;
        subsonicApi.scrobble(credentials, track.id, true).catch(() => {});
      }
    });
  }, []);
}
