import { create } from "zustand";

const STORAGE_KEY = "spotidrome.settings";

/** When to show a desktop notification on track change. */
export type TrackNotificationMode = "off" | "background" | "always";

interface StoredSettings {
  scrobbleEnabled: boolean;
  trackNotifications: TrackNotificationMode;
}

const DEFAULTS: StoredSettings = {
  scrobbleEnabled: true,
  trackNotifications: "background",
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

interface SettingsState extends StoredSettings {
  setScrobbleEnabled: (enabled: boolean) => void;
  setTrackNotifications: (mode: TrackNotificationMode) => void;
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

    setTrackNotifications: (mode) => {
      const next = { ...get(), trackNotifications: mode };
      persist(next);
      set({ trackNotifications: mode });
    },
  };
});
