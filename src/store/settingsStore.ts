import { create } from "zustand";
import { isTauriApp } from "../utils/platformFetch";

const STORAGE_KEY = "spotidrome.settings";

interface StoredSettings {
  scrobbleEnabled: boolean;
  minimizeToTray: boolean;
}

const DEFAULTS: StoredSettings = {
  scrobbleEnabled: true,
  minimizeToTray: true,
};

function loadSettings(): StoredSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULTS };
  }
}

function persist(settings: StoredSettings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

async function syncMinimizeToTrayToBackend(enabled: boolean) {
  if (!isTauriApp()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("set_minimize_to_tray", { enabled });
  } catch {
    // Desktop shell doesn't expose the command (e.g. older build) — ignore.
  }
}

interface SettingsState extends StoredSettings {
  setScrobbleEnabled: (enabled: boolean) => void;
  setMinimizeToTray: (enabled: boolean) => void;
  /** Re-applies the persisted minimize-to-tray preference to the Tauri backend on startup. */
  syncDesktopSettings: () => void;
}

export const useSettingsStore = create<SettingsState>((set, get) => {
  const initial = loadSettings();

  return {
    ...initial,

    setScrobbleEnabled: (enabled) => {
      const next = { ...get(), scrobbleEnabled: enabled };
      persist(next);
      set({ scrobbleEnabled: enabled });
    },

    setMinimizeToTray: (enabled) => {
      const next = { ...get(), minimizeToTray: enabled };
      persist(next);
      set({ minimizeToTray: enabled });
      syncMinimizeToTrayToBackend(enabled);
    },

    syncDesktopSettings: () => {
      syncMinimizeToTrayToBackend(get().minimizeToTray);
    },
  };
});
