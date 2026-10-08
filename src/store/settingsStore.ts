import { create } from "zustand";

const STORAGE_KEY = "spotidrome.settings";

interface StoredSettings {
  scrobbleEnabled: boolean;
  bluetoothAutoResume: boolean;
  wifiOnlyDownloads: boolean;
}

const DEFAULTS: StoredSettings = {
  scrobbleEnabled: true,
  bluetoothAutoResume: false,
  wifiOnlyDownloads: true,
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
  setBluetoothAutoResume: (enabled: boolean) => void;
  setWifiOnlyDownloads: (enabled: boolean) => void;
  setScrobbleEnabled: (enabled: boolean) => void;
}

export const useSettingsStore = create<SettingsState>((set, get) => {
  const initial = loadSettings();

  return {
    ...initial,

    setBluetoothAutoResume: (enabled) => {
      persist({ ...get(), bluetoothAutoResume: enabled });
      set({ bluetoothAutoResume: enabled });
    },
    setWifiOnlyDownloads: (enabled) => {
      persist({ ...get(), wifiOnlyDownloads: enabled });
      set({ wifiOnlyDownloads: enabled });
    },
    setScrobbleEnabled: (enabled) => {
      const next = { ...get(), scrobbleEnabled: enabled };
      persist(next);
      set({ scrobbleEnabled: enabled });
    },
  };
});
