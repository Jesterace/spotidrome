import { create } from "zustand";
import { persist } from "zustand/middleware";
import { getDirectDownloadUrl } from "../api/subsonic";
import type { SubsonicCredentials } from "../api/subsonic";
import type { SubsonicSong } from "../types/subsonic";
import { isTauriApp } from "../utils/platformFetch";

type DownloadStatus = "downloading" | "downloaded" | "failed";

export interface OfflineTrack {
  status: DownloadStatus;
  song: SubsonicSong;
  /** Where the file is, once downloaded. */
  path?: string;
  error?: string;
}

interface OfflineState {
  /** Keyed by song id. */
  tracks: Record<string, OfflineTrack>;
  /** Saves one song; rejects (and marks it failed) if that doesn't work. */
  download: (credentials: SubsonicCredentials, song: SubsonicSong) => Promise<void>;
  /** Saves songs one after another; returns how many failed. */
  downloadAll: (credentials: SubsonicCredentials, songs: SubsonicSong[]) => Promise<number>;
  remove: (songId: string) => Promise<void>;
  /** The downloaded file of a song, if it has one. */
  localPath: (songId: string) => string | undefined;
}

async function call<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

/** Songs saved on this computer (desktop app only). See src-tauri/src/offline.rs. */
export const useOfflineStore = create<OfflineState>()(
  persist(
    (set, get) => {
      const setTrack = (id: string, track: OfflineTrack) =>
        set((s) => ({ tracks: { ...s.tracks, [id]: track } }));

      return {
        tracks: {},

        download: async (credentials, song) => {
          if (!isTauriApp()) throw new Error("Downloads need the desktop app.");
          const status = get().tracks[song.id]?.status;
          if (status === "downloading" || status === "downloaded") return;
          setTrack(song.id, { status: "downloading", song });
          try {
            const path = await call<string>("offline_download", {
              url: getDirectDownloadUrl(credentials, song.id),
              trackId: song.id,
              extension: song.suffix ?? "",
            });
            setTrack(song.id, { status: "downloaded", song, path });
          } catch (err) {
            // Tauri commands reject with a plain string.
            const error = err instanceof Error ? err : new Error(String(err));
            setTrack(song.id, { status: "failed", song, error: error.message });
            throw error;
          }
        },

        downloadAll: async (credentials, songs) => {
          let failed = 0;
          for (const song of songs) {
            try {
              await get().download(credentials, song);
            } catch {
              failed += 1; // Listed on the Downloads page; carry on with the rest.
            }
          }
          return failed;
        },

        remove: async (songId) => {
          const track = get().tracks[songId];
          if (!track || track.status === "downloading") return;
          if (track.path) await call("offline_remove", { path: track.path });
          set((s) => {
            const tracks = { ...s.tracks };
            delete tracks[songId];
            return { tracks };
          });
        },

        localPath: (songId) => {
          const track = get().tracks[songId];
          return track?.status === "downloaded" ? track.path : undefined;
        },
      };
    },
    {
      name: "spotidrome.offline",
      partialize: (s) => ({
        tracks: Object.fromEntries(
          Object.entries(s.tracks).filter(([, track]) => track.status === "downloaded"),
        ),
      }),
    },
  ),
);
