import { create } from "zustand";
import { subsonicApi, type SubsonicCredentials } from "../api/subsonic";
import { useOfflineStore } from "./offlineStore";
import { useSettingsStore } from "./settingsStore";
import { useAuthStore } from "./authStore";

interface Progress {
  running: boolean;
  total: number;
  completed: number;
  failed: number;
  current: string;
  error: string;
  run: (credentials: SubsonicCredentials, automatic?: boolean) => Promise<void>;
}

export const useLikedDownloadsStore = create<Progress>((set, get) => ({
  running: false, total: 0, completed: 0, failed: 0, current: "", error: "",
  run: async (credentials, automatic = false) => {
    if (get().running) return;
    set({ running: true, total: 0, completed: 0, failed: 0, current: "Loading Liked Songs…", error: "" });
    try {
      const starred = await subsonicApi.getStarred2(credentials);
      const songs = [...new Map((starred.song ?? []).map(song => [song.id, song])).values()];
      set({ total: songs.length });
      for (const song of songs) {
        if (useAuthStore.getState().credentials !== credentials ||
            (automatic && !useSettingsStore.getState().autoDownloadLiked)) break;
        set({ current: song.title });
        try {
          await useOfflineStore.getState().download(credentials, song);
          if (useOfflineStore.getState().tracks[song.id]?.status === "downloaded") {
            set(state => ({ completed: state.completed + 1 }));
          } else {
            set(state => ({ failed: state.failed + 1 }));
          }
        } catch (error) {
          set(state => ({ failed: state.failed + 1, error: String(error) }));
        }
      }
    } catch (error) {
      set({ error: String(error) });
    } finally {
      set({ running: false, current: "" });
    }
  },
}));
