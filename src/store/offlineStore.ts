import { create } from "zustand";
import { persist } from "zustand/middleware";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { getDirectDownloadUrl } from "../api/subsonic";
import type { SubsonicCredentials } from "../api/subsonic";
import type { SubsonicSong } from "../types/subsonic";
import { isTauriApp } from "../utils/platformFetch";

import { useSettingsStore } from "./settingsStore";

type DownloadStatus = "downloading" | "downloaded" | "failed";

interface OfflineTrack {
  path?: string;
  status: DownloadStatus;
  error?: string;
  song?: SubsonicSong;
}

interface OfflineState {
  tracks: Record<string, OfflineTrack>;
  download: (credentials: SubsonicCredentials, song: SubsonicSong) => Promise<void>;
  downloadAll: (credentials: SubsonicCredentials, songs: SubsonicSong[]) => Promise<void>;
  remove: (songId: string) => Promise<void>;
  playbackUrl: (songId: string) => string | undefined;
}

export const useOfflineStore = create<OfflineState>()(
  persist(
    (set, get) => ({
      tracks: {},
      download: async (credentials, song) => {
        if (!isTauriApp()) throw new Error("Offline downloads require the installed app.");
        if (get().tracks[song.id]?.status === "downloading" || get().tracks[song.id]?.status === "downloaded") return;
        set((state) => ({
          tracks: { ...state.tracks, [song.id]: { status: "downloading", song } },
        }));
        try {
          const path = await invoke<string>("offline_download", {
            url: getDirectDownloadUrl(credentials, song.id),
            trackId: song.id,
            extension: song.suffix ?? "audio",
            wifiOnly: useSettingsStore.getState().wifiOnlyDownloads,
          });
          set((state) => ({
            tracks: { ...state.tracks, [song.id]: { status: "downloaded", path, song } },
          }));
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          set((state) => ({
            tracks: { ...state.tracks, [song.id]: { status: "failed", error: message, song } },
          }));
          throw error;
        }
      },
      downloadAll: async (credentials, songs) => {
        for (const song of songs) {
          if (get().tracks[song.id]?.status === "downloaded") continue;
          try { await get().download(credentials, song); }
          catch { /* Keep the failed row visible and continue the collection. */ }
        }
      },
      remove: async (songId) => {
        if (get().tracks[songId]?.status === "downloading") return;
        const path = get().tracks[songId]?.path;
        if (path && isTauriApp()) await invoke("offline_remove", { path });
        set((state) => {
          const tracks = { ...state.tracks };
          delete tracks[songId];
          return { tracks };
        });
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
