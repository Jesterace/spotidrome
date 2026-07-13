import { create } from "zustand";
import { subsonicApi, type SubsonicCredentials } from "../api/subsonic";
import type { SubsonicPlaylist } from "../types/subsonic";

interface PlaylistState {
  playlists: SubsonicPlaylist[];
  loaded: boolean;
  loadPlaylists: (creds: SubsonicCredentials) => Promise<void>;
  createPlaylist: (creds: SubsonicCredentials, name: string) => Promise<SubsonicPlaylist>;
  deletePlaylist: (creds: SubsonicCredentials, id: string) => Promise<void>;
}

export const usePlaylistStore = create<PlaylistState>((set, get) => ({
  playlists: [],
  loaded: false,

  loadPlaylists: async (creds) => {
    const playlists = await subsonicApi.getPlaylists(creds);
    set({ playlists, loaded: true });
  },

  createPlaylist: async (creds, name) => {
    const playlist = await subsonicApi.createPlaylist(creds, name);
    set({ playlists: [...get().playlists, playlist] });
    return playlist;
  },

  deletePlaylist: async (creds, id) => {
    await subsonicApi.deletePlaylist(creds, id);
    set({ playlists: get().playlists.filter((p) => p.id !== id) });
  },
}));
