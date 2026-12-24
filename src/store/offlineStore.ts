import { create } from "zustand";
import { persist } from "zustand/middleware";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { getDirectDownloadUrl } from "../api/subsonic";
import type { SubsonicCredentials } from "../api/subsonic";
import type { SubsonicSong } from "../types/subsonic";
import { isTauriApp } from "../utils/platformFetch";

import { useSettingsStore } from "./settingsStore";

import { downloadProfile, type DownloadQuality } from "../utils/downloadQuality";

type DownloadStatus = "downloading" | "downloaded" | "failed";

export interface OfflineTrack {
  path?: string;
  size?: number;
  status: DownloadStatus;
  error?: string;
  song?: SubsonicSong;
  quality?: DownloadQuality;
}

interface OfflineState {
  tracks: Record<string, OfflineTrack>;
  download: (credentials: SubsonicCredentials, song: SubsonicSong) => Promise<void>;
  /** Saves songs one after another; returns how many failed. */
  downloadAll: (credentials: SubsonicCredentials, songs: SubsonicSong[]) => Promise<number>;
  remove: (songId: string) => Promise<void>;
  localPath: (songId: string) => Promise<string | undefined>;
  playbackUrl: (songId: string) => string | undefined;
}

const inFlight = new Map<string, Promise<void>>();

export const useOfflineStore = create<OfflineState>()(
  persist(
    (set, get) => ({
      tracks: {},
      download: async (credentials, song) => {
        if (!isTauriApp()) throw new Error("Offline downloads require the installed app.");
        const active = inFlight.get(song.id);
        if (active) return active;
        const task = (async () => {
        const previous = get().tracks[song.id];
        if (previous?.status === "downloaded" && previous.path) {
          const size = await invoke<number>("offline_file_size", { path: previous.path }).catch(() => 0);
          if (size > 0 && (previous.size === undefined || previous.size === size)) {
            return;
          }
        }
        const profile = downloadProfile(useSettingsStore.getState().downloadQuality, song.suffix);
        set((state) => ({
          tracks: { ...state.tracks, [song.id]: { status: "downloading", song, quality: profile.quality } },
        }));
        try {
          const path = await invoke<string>("offline_download", {
            url: getDirectDownloadUrl(credentials, song.id, profile.quality),
            trackId: song.id,
            extension: profile.extension,
            wifiOnly: useSettingsStore.getState().wifiOnlyDownloads,
          });
          const size = await invoke<number>("offline_file_size", { path });
          if (size <= 0) throw new Error("Downloaded file is missing or empty. Retry download.");
          set((state) => ({
            tracks: { ...state.tracks, [song.id]: { status: "downloaded", path, size, song, quality: profile.quality } },
          }));
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          set((state) => ({
            tracks: { ...state.tracks, [song.id]: { status: "failed", error: message, song, quality: profile.quality } },
          }));
          throw error;
        }
        })();
        inFlight.set(song.id, task);
        try { await task; } finally { inFlight.delete(song.id); }
      },
      downloadAll: async (credentials, songs) => {
        let failed = 0;
        for (const song of songs) {
          try { await get().download(credentials, song); }
          catch { failed += 1; /* Keep the failed row visible and continue the collection. */ }
        }
        return failed;
      },
      remove: async (songId) => {
        if (inFlight.has(songId)) return;
        const path = get().tracks[songId]?.path;
        if (path && isTauriApp()) await invoke("offline_remove", { path });
        set((state) => {
          const tracks = { ...state.tracks };
          delete tracks[songId];
          return { tracks };
        });
      },
      localPath: async (songId) => {
        const entry = get().tracks[songId];
        if (entry?.status !== "downloaded" || !entry.path) return undefined;
        const size = await invoke<number>("offline_file_size", { path: entry.path }).catch(() => 0);
        return size > 0 && (entry.size === undefined || entry.size === size) ? entry.path : undefined;
      },
      playbackUrl: (songId) => {
        const entry = get().tracks[songId];
        return entry?.status === "downloaded" && entry.path
          ? convertFileSrc(entry.path)
          : undefined;
      },
    }),
    {
      name: "spotidrome.offline",
      partialize: (state) => ({
        tracks: Object.fromEntries(
          Object.entries(state.tracks).filter(([, track]) => track.status === "downloaded"),
        ),
      }),
    },
  ),
);
