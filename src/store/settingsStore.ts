import { create } from "zustand";

const STORAGE_KEY = "spotidrome.settings";

interface StoredSettings {
  scrobbleEnabled: boolean;
}

const DEFAULTS: StoredSettings = {
  scrobbleEnabled: true,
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
  };
});
