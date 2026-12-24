import { create } from "zustand";
import {
  lidarrApi,
  normalizeArtistName,
  type LidarrAddDefaults,
  type LidarrConnection,
} from "../api/lidarr";
import { deletePassword, loadPassword, savePassword } from "../utils/secretStore";

// Lidarr address and add-defaults live in localStorage; the API key goes to
// the system keyring (KWallet), like the Navidrome password.
const STORAGE_KEY = "spotidrome.lidarr";

export interface LidarrSettings extends LidarrAddDefaults {
  url: string;
}

function keyringAccount(url: string) {
  return `lidarr@${url}`;
}

function readSettings(): LidarrSettings | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<LidarrSettings>;
    if (
      typeof s.url !== "string" ||
      typeof s.rootFolderPath !== "string" ||
      typeof s.qualityProfileId !== "number" ||
      typeof s.metadataProfileId !== "number"
    ) {
      return null;
    }
    return s as LidarrSettings;
  } catch {
    return null;
  }
}

interface LidarrState {
  settings: LidarrSettings | null;
  apiKey: string | null;
  loaded: boolean;
  /** Normalised names of artists already in Lidarr (fetched once per session). */
  knownArtists: Set<string> | null;
  load: () => Promise<void>;
  save: (settings: LidarrSettings, apiKey: string) => Promise<void>;
  remove: () => Promise<void>;
  connection: () => LidarrConnection | null;
  refreshKnownArtists: () => Promise<void>;
  markAdded: (name: string) => void;
}

let loadPromise: Promise<void> | null = null;

export const useLidarrStore = create<LidarrState>((set, get) => ({
  settings: null,
  apiKey: null,
  loaded: false,
  knownArtists: null,

  load: () => {
    loadPromise ??= (async () => {
      const settings = readSettings();
      let apiKey: string | null = null;
      if (settings) {
        try {
          apiKey = await loadPassword(keyringAccount(settings.url));
        } catch {
          apiKey = null;
        }
      }
      set({ settings, apiKey, loaded: true });
    })();
    return loadPromise;
  },

  save: async (settings, apiKey) => {
    const previous = get().settings;
    await savePassword(keyringAccount(settings.url), apiKey);
    if (previous && previous.url !== settings.url) {
      await deletePassword(keyringAccount(previous.url)).catch(() => {});
    }
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        url: settings.url,
        rootFolderPath: settings.rootFolderPath,
        qualityProfileId: settings.qualityProfileId,
        metadataProfileId: settings.metadataProfileId,
      }),
    );
    set({ settings, apiKey, loaded: true, knownArtists: null });
  },

  remove: async () => {
    const settings = get().settings;
    if (settings) await deletePassword(keyringAccount(settings.url)).catch(() => {});
    localStorage.removeItem(STORAGE_KEY);
    set({ settings: null, apiKey: null, knownArtists: null });
  },

  connection: () => {
    const { settings, apiKey } = get();
    return settings && apiKey ? { url: settings.url, apiKey } : null;
  },

  refreshKnownArtists: async () => {
    const conn = get().connection();
    if (!conn) return;
    const artists = await lidarrApi.artists(conn);
    set({ knownArtists: new Set(artists.map((a) => normalizeArtistName(a.artistName))) });
  },

  markAdded: (name) => {
    const known = new Set(get().knownArtists ?? []);
    known.add(normalizeArtistName(name));
    set({ knownArtists: known });
  },
}));
