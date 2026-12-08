import { create } from "zustand";
import type { SubsonicCredentials } from "../api/subsonic";
import { usePlayerStore } from "./playerStore";
import { showError } from "./toastStore";
import { isAndroidTauriApp } from "../utils/platformFetch";
import {
  accountKey,
  deletePassword,
  errorText,
  keyringAvailable,
  loadPassword,
  savePassword,
} from "../utils/secretStore";

// Desktop passwords go to the OS keyring. Android keeps its existing login in
// the app's private WebView storage so it can start without a network.
const STORAGE_KEY = "spotidrome.config";

interface SavedServer {
  serverUrl: string;
  username: string;
}

/** Android and older versions store `password` here in plain text. */
type StoredConfig = SavedServer & { password?: string };

function readStored(): StoredConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredConfig>;
    if (typeof parsed.serverUrl !== "string" || typeof parsed.username !== "string") return null;
    return parsed as StoredConfig;
  } catch {
    return null;
  }
}

function writeServer(server: SavedServer) {
  // Deliberately rebuilt from the two fields so a password can never sneak in.
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ serverUrl: server.serverUrl, username: server.username }),
  );
}

interface AuthState {
  /** "loading" while the password is being fetched from the keyring at startup. */
  status: "loading" | "ready";
  credentials: SubsonicCredentials | null;
  isConfigured: boolean;
  /** Server/username to prefill the login form when the password is missing. */
  savedServer: SavedServer | null;
  /** Explains on the login screen why a login is needed (e.g. keyring problem). */
  notice: string | null;
  init: () => Promise<void>;
  setCredentials: (creds: SubsonicCredentials) => Promise<void>;
  logout: () => void;
}

let initPromise: Promise<void> | null = null;

export const useAuthStore = create<AuthState>((set, get) => ({
  status: "loading",
  credentials: null,
  isConfigured: false,
  savedServer: null,
  notice: null,

  init: () => {
    initPromise ??= (async () => {
      const stored = readStored();
      if (!stored) {
        set({ status: "ready" });
        return;
      }
      const server = { serverUrl: stored.serverUrl, username: stored.username };
      const account = accountKey(server.serverUrl, server.username);

      if (typeof stored.password === "string" && stored.password) {
        const password = stored.password;
        if (isAndroidTauriApp()) {
          set({
            status: "ready",
            credentials: { ...server, password },
            isConfigured: true,
            savedServer: server,
          });
          return;
        }
        // Remove the legacy plain-text password even when migration fails.
        writeServer(server);
        let notice: string | null = null;
        if (keyringAvailable()) {
          try {
            await savePassword(account, password);
          } catch (err) {
            notice = `Couldn't save your password to KWallet (${errorText(err)}). You'll need to log in again next time.`;
          }
        }
        set({
          status: "ready",
          credentials: { ...server, password },
          isConfigured: true,
          savedServer: server,
        });
        if (notice) showError(notice, null);
        return;
      }

      if (!keyringAvailable()) {
        set({ status: "ready", savedServer: server });
        return;
      }

      try {
        const password = await loadPassword(account);
        if (password) {
          set({
            status: "ready",
            credentials: { ...server, password },
            isConfigured: true,
            savedServer: server,
          });
        } else {
          set({
            status: "ready",
            savedServer: server,
            notice: "Your saved password wasn't found in KWallet. Please log in again.",
          });
        }
      } catch (err) {
        set({
          status: "ready",
          savedServer: server,
          notice: `Couldn't read your password from KWallet (${errorText(err)}). Please log in again.`,
        });
      }
    })();
    return initPromise;
  },

  setCredentials: async (creds) => {
    const server = { serverUrl: creds.serverUrl, username: creds.username };
    if (isAndroidTauriApp()) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...server, password: creds.password }));
      set({ credentials: creds, isConfigured: true, savedServer: server, notice: null });
      return;
    }
    writeServer(server);
    let failure: unknown = null;
    try {
      await savePassword(accountKey(server.serverUrl, server.username), creds.password);
    } catch (err) {
      failure = err;
    }
    set({ credentials: creds, isConfigured: true, savedServer: server, notice: null });
    if (failure) {
      showError(
        `Logged in, but couldn't save your password to KWallet (${errorText(failure)}). You'll need to log in again next time`,
        null,
      );
    }
  },

  logout: () => {
    // Stop playback and drop the old server's queue before leaving.
    usePlayerStore.getState().reset();
    const creds = get().credentials;
    if (creds) {
      deletePassword(accountKey(creds.serverUrl, creds.username)).catch(() => {});
    }
    localStorage.removeItem(STORAGE_KEY);
    set({ credentials: null, isConfigured: false, savedServer: null, notice: null });
  },
}));
