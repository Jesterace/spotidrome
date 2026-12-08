import type { SubsonicSong } from "../types/subsonic";

export function songs(count: number, prefix = "s", duration = 200): SubsonicSong[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}${i + 1}`,
    title: `${prefix.toUpperCase()}${i + 1}`,
    artist: "Artist",
    album: "Album",
    duration,
    coverArt: `al-${prefix}${i + 1}`,
  }));
}

/** Simulates the app window firing an event (e.g. "beforeunload"). */
export function fireWindowEvent(name: string) {
  const listeners = (globalThis as unknown as { __windowListeners: Map<string, Set<() => void>> })
    .__windowListeners;
  listeners.get(name)?.forEach((fn) => fn());
}

/** Pretend to be (or not be) inside the Tauri desktop app. */
export function setDesktopApp(on: boolean) {
  const g = globalThis as unknown as Record<string, unknown>;
  if (on) g.__TAURI_INTERNALS__ = {};
  else delete g.__TAURI_INTERNALS__;
}

export const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
