import { useEffect } from "react";
import { usePlayerStore } from "../store/playerStore";

const SEEK_STEP = 5;
const VOLUME_STEP = 0.05;

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    el.isContentEditable
  );
}

export function useKeyboardShortcuts() {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (isTypingTarget(e.target)) return;

      const {
        togglePlay,
        requestSeek,
        currentTime,
        duration,
        setVolume,
        volume,
      } = usePlayerStore.getState();

      switch (e.key) {
        case " ":
          e.preventDefault();
          togglePlay();
          break;
        case "ArrowRight":
          e.preventDefault();
          requestSeek(Math.min(duration || 0, currentTime + SEEK_STEP));
          break;
        case "ArrowLeft":
          e.preventDefault();
          requestSeek(Math.max(0, currentTime - SEEK_STEP));
          break;
        case "ArrowUp":
          e.preventDefault();
          setVolume(Math.min(1, volume + VOLUME_STEP));
          break;
        case "ArrowDown":
          e.preventDefault();
          setVolume(Math.max(0, volume - VOLUME_STEP));
          break;
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
