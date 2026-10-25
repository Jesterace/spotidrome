import { useEffect } from "react";
import { getDirectCoverArtUrl } from "../api/subsonic";
import { useAuthStore } from "../store/authStore";
import { usePlayerStore } from "../store/playerStore";
import { useSettingsStore } from "../store/settingsStore";
import { isTauriApp } from "../utils/platformFetch";

type PlayerState = ReturnType<typeof usePlayerStore.getState>;

interface MediaControlPayload {
  action: "play" | "pause" | "toggle" | "next" | "previous" | "seekBy" | "seekTo";
  seconds?: number;
}

/** A position jump bigger than this between updates is a seek, not playback. */
const SEEK_JUMP_SEC = 2;

/**
 * Desktop integration (see src-tauri/src/media.rs):
 * - keeps the system "now playing" info (MPRIS: Plasma media widget, lock
 *   screen) in sync with the player,
 * - handles keyboard media keys / widget buttons, and
 * - shows a notification with cover art when the track changes.
 */
export function useMediaControls() {
  useEffect(() => {
    if (!isTauriApp()) return;

    let disposed = false;
    let unlisten: (() => void) | null = null;
    const invokePromise = import("@tauri-apps/api/core").then((m) => m.invoke);
    const call = (cmd: string, args?: Record<string, unknown>) => {
      invokePromise.then((invoke) => invoke(cmd, args)).catch(() => {});
    };

    // Media keys and widget buttons.
    import("@tauri-apps/api/event")
      .then(({ listen }) =>
        listen<MediaControlPayload>("media://control", ({ payload }) => {
          const s = usePlayerStore.getState();
          if (s.currentIndex < 0) return;
          switch (payload.action) {
            case "play":
              s.play();
              break;
            case "pause":
              s.pause();
              break;
            case "toggle":
              s.togglePlay();
              break;
            case "next":
              s.next();
              break;
            case "previous":
              s.prev();
              break;
            case "seekBy": {
              const length = s.duration || s.queue[s.currentIndex]?.duration || 0;
              let target = Math.max(0, s.currentTime + (payload.seconds ?? 0));
              if (length > 0) target = Math.min(length, target);
              s.requestSeek(target);
              break;
            }
            case "seekTo":
              s.requestSeek(Math.max(0, payload.seconds ?? 0));
              break;
          }
        }),
      )
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch(() => {});

    // Push player changes out to the desktop.
    let lastQueueId: string | null = null;
    let lastToken = -1;
    let lastPlaying: boolean | null = null;
    let lastTime = 0;

    const sync = (state: PlayerState) => {
      const track = state.currentIndex >= 0 ? state.queue[state.currentIndex] : undefined;
      if (!track) {
        if (lastQueueId !== null) call("media_clear");
        lastQueueId = null;
        lastPlaying = null;
        return;
      }

      const trackChanged = track.queueId !== lastQueueId;
      const reloaded = trackChanged || state.playToken !== lastToken;
      const credentials = useAuthStore.getState().credentials;

      if (reloaded && credentials) {
        const mode = useSettingsStore.getState().trackNotifications;
        // Repeat-one loops reload the same track; only notify for a new one.
        const notify =
          trackChanged &&
          state.isPlaying &&
          mode !== "off" &&
          (mode === "always" || !document.hasFocus());
        call("media_set_track", {
          track: {
            title: track.title,
            artist: track.artist ?? null,
            album: track.album ?? null,
            duration: track.duration ?? null,
            coverUrl: getDirectCoverArtUrl(credentials, track.coverArt, 300) ?? null,
            coverKey: track.coverArt ?? null,
          },
          notify,
        });
      }

      const seeked = Math.abs(state.currentTime - lastTime) > SEEK_JUMP_SEC;
      if (reloaded || state.isPlaying !== lastPlaying || seeked) {
        call("media_set_playback", { playing: state.isPlaying, position: state.currentTime });
      }

      lastQueueId = track.queueId;
      lastToken = state.playToken;
      lastPlaying = state.isPlaying;
      lastTime = state.currentTime;
    };

    sync(usePlayerStore.getState());
    const unsubscribe = usePlayerStore.subscribe(sync);

    return () => {
      disposed = true;
      unsubscribe();
      unlisten?.();
    };
  }, []);
}
