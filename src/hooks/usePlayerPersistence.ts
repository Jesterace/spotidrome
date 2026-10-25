import { useEffect } from "react";
import { usePlayerStore } from "../store/playerStore";
import { savePlayer } from "../store/playerPersistence";

type PlayerState = ReturnType<typeof usePlayerStore.getState>;

/** How often the playback position is saved while a song plays. */
const POSITION_SAVE_MS = 5000;

function snapshot(s: PlayerState) {
  // After the queue ran out there's nothing to resume mid-song.
  const position =
    s.resumeAt ?? (s.trackFinished ? 0 : s.currentTime);
  return {
    queue: s.queue,
    originalOrder: s.shuffle ? s.originalQueue.map((q) => q.queueId) : null,
    currentIndex: s.currentIndex,
    position,
    shuffle: s.shuffle,
    repeat: s.repeat,
    volume: s.volume,
  };
}

/** Saves the queue, position, shuffle/repeat and volume as they change. */
export function usePlayerPersistence() {
  useEffect(() => {
    let lastPositionSave = 0;
    let pending: ReturnType<typeof setTimeout> | null = null;

    const saveNow = () => {
      if (pending) {
        clearTimeout(pending);
        pending = null;
      }
      lastPositionSave = Date.now();
      savePlayer(snapshot(usePlayerStore.getState()));
    };
    // Bundle bursts of changes (e.g. drag-reordering) into one write.
    const saveSoon = () => {
      if (!pending) pending = setTimeout(saveNow, 300);
    };

    const unsubscribe = usePlayerStore.subscribe((s, prev) => {
      const structural =
        s.queue !== prev.queue ||
        s.originalQueue !== prev.originalQueue ||
        s.currentIndex !== prev.currentIndex ||
        s.shuffle !== prev.shuffle ||
        s.repeat !== prev.repeat ||
        s.volume !== prev.volume ||
        s.isPlaying !== prev.isPlaying ||
        s.resumeAt !== prev.resumeAt;
      if (structural) {
        saveSoon();
      } else if (s.currentTime !== prev.currentTime && Date.now() - lastPositionSave > POSITION_SAVE_MS) {
        saveNow();
      }
    });

    // Catch the exact position when the window closes.
    window.addEventListener("pagehide", saveNow);
    window.addEventListener("beforeunload", saveNow);

    return () => {
      unsubscribe();
      window.removeEventListener("pagehide", saveNow);
      window.removeEventListener("beforeunload", saveNow);
      if (pending) saveNow();
    };
  }, []);
}
