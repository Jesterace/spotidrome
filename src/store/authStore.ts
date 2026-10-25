import { create } from "zustand";
import type { SubsonicCredentials } from "../api/subsonic";
import { usePlayerStore } from "./playerStore";

// This is a homelab tool for personal/local network use, so we intentionally
// store the server URL, username, and password in plaintext in localStorage
// rather than pulling in a full auth/session layer.
const STORAGE_KEY = "spotidrome.config";

type StoredConfig = SubsonicCredentials;

function loadConfig(): StoredConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredConfig;
  } catch {
    return null;
  }
}

interface AuthState {
  credentials: SubsonicCredentials | null;
  isConfigured: boolean;
  setCredentials: (creds: SubsonicCredentials) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => {
  const initial = loadConfig();
  return {
    credentials: initial,
    isConfigured: initial !== null,
    setCredentials: (creds) => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(creds));
      set({ credentials: creds, isConfigured: true });
    },
    logout: () => {
      // Stop playback and drop the old server's queue before leaving.
      usePlayerStore.getState().reset();
      localStorage.removeItem(STORAGE_KEY);
      set({ credentials: null, isConfigured: false });
    },
  };
});
