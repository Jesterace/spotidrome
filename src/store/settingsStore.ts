import { create } from "zustand";

const STORAGE_KEY = "spotidrome.settings";

/** When to show a desktop notification on track change. */
export type TrackNotificationMode = "off" | "background" | "always";
/** ReplayGain volume levelling (desktop app only). */
export type ReplayGainMode = "off" | "track" | "album";

interface StoredSettings {
  scrobbleEnabled: boolean;
  trackNotifications: TrackNotificationMode;
  replayGain: ReplayGainMode;
}

const DEFAULTS: StoredSettings = {
  scrobbleEnabled: true,
  trackNotifications: "background",
  replayGain: "track",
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
  setReplayGain: (mode: ReplayGainMode) => void;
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

    setReplayGain: (mode) => {
      const next = { ...get(), replayGain: mode };
      persist(next);
      set({ replayGain: mode });
    },
  };
});
