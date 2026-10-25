import { useEffect } from "react";
import { usePlayerStore } from "../store/playerStore";

const SEEK_STEP = 5;
const VOLUME_STEP = 0.05;

/** Input types that don't take typed text; shortcuts stay active on these (e.g. sliders). */
const NON_TEXT_INPUT_TYPES = new Set(["range", "checkbox", "radio", "button", "submit", "reset", "color", "file"]);

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (el instanceof HTMLInputElement) return !NON_TEXT_INPUT_TYPES.has(el.type);
  return (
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
        queue,
        currentIndex,
      } = usePlayerStore.getState();
      // mpv reports the real length a moment after a track starts; fall back
      // to the library's length until then.
      const trackLength = duration || queue[currentIndex]?.duration || 0;

      switch (e.key) {
        case " ":
          e.preventDefault();
          togglePlay();
          break;
        case "ArrowRight":
          e.preventDefault();
          // With no known length, skip it rather than jumping back to 0:00.
          if (trackLength > 0) requestSeek(Math.min(trackLength, currentTime + SEEK_STEP));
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
