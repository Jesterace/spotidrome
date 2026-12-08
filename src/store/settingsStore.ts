import { create } from "zustand";

import { normalizeDownloadQuality, type DownloadQuality } from "../utils/downloadQuality";

const STORAGE_KEY = "spotidrome.settings";

/** When to show a desktop notification on track change. */
export type TrackNotificationMode = "off" | "background" | "always";
/** ReplayGain volume levelling (desktop app only). */
export type ReplayGainMode = "off" | "track" | "album";

interface StoredSettings {
  scrobbleEnabled: boolean;
  bluetoothAutoResume: boolean;
  autoDownloadLiked: boolean;
  wifiOnlyDownloads: boolean;
  downloadQuality: DownloadQuality;
  trackNotifications: TrackNotificationMode;
  replayGain: ReplayGainMode;
}

const DEFAULTS: StoredSettings = {
  scrobbleEnabled: true,
  bluetoothAutoResume: false,
  autoDownloadLiked: false,
  wifiOnlyDownloads: true,
  downloadQuality: "original",
  trackNotifications: "background",
  replayGain: "track",
};

function loadSettings(): StoredSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const stored = JSON.parse(raw);
    return { ...DEFAULTS, ...stored, downloadQuality: normalizeDownloadQuality(stored.downloadQuality) };
  } catch {
    return { ...DEFAULTS };
  }
}

function persist(settings: StoredSettings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

interface SettingsState extends StoredSettings {
  setAutoDownloadLiked: (enabled: boolean) => void;
  setDownloadQuality: (quality: DownloadQuality) => void;
  setBluetoothAutoResume: (enabled: boolean) => void;
  setWifiOnlyDownloads: (enabled: boolean) => void;
  setScrobbleEnabled: (enabled: boolean) => void;
  setTrackNotifications: (mode: TrackNotificationMode) => void;
  setReplayGain: (mode: ReplayGainMode) => void;
}

export const useSettingsStore = create<SettingsState>((set, get) => {
  const initial = loadSettings();

  return {
    ...initial,

    setAutoDownloadLiked: (enabled) => {
      persist({ ...get(), autoDownloadLiked: enabled });
      set({ autoDownloadLiked: enabled });
    },
    setDownloadQuality: (quality) => {
      const downloadQuality = normalizeDownloadQuality(quality);
      persist({ ...get(), downloadQuality });
      set({ downloadQuality });
    },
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
