import { create } from "zustand";
import { subsonicApi, type SubsonicCredentials } from "../api/subsonic";
import type { SubsonicAlbum, SubsonicSong } from "../types/subsonic";
import { showError } from "./toastStore";

interface LibraryState {
  starredSongIds: Set<string>;
  starredAlbumIds: Set<string>;
  starredSongs: SubsonicSong[];
  starredAlbums: SubsonicAlbum[];
  loaded: boolean;

  loadStarred: (creds: SubsonicCredentials) => Promise<void>;
  toggleStarSong: (creds: SubsonicCredentials, song: SubsonicSong) => Promise<void>;
  toggleStarAlbum: (creds: SubsonicCredentials, album: SubsonicAlbum) => Promise<void>;
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  starredSongIds: new Set(),
  starredAlbumIds: new Set(),
  starredSongs: [],
  starredAlbums: [],
  loaded: false,

  loadStarred: async (creds) => {
    const starred = await subsonicApi.getStarred2(creds);
    set({
      starredSongIds: (starred.song ?? []).reduce((acc, s) => acc.add(s.id), new Set<string>()),
      starredAlbumIds: (starred.album ?? []).reduce((acc, a) => acc.add(a.id), new Set<string>()),
      starredSongs: starred.song ?? [],
      starredAlbums: starred.album ?? [],
      loaded: true,
    });
  },

  toggleStarSong: async (creds, song) => {
    const isStarred = get().starredSongIds.has(song.id);
    try {
      if (isStarred) {
        await subsonicApi.unstar(creds, { id: song.id });
      } else {
        await subsonicApi.star(creds, { id: song.id });
      }
    } catch (err) {
      showError(isStarred ? "Couldn't remove from Your Library" : "Couldn't save to Your Library", err);
      return;
    }
    set((s) => {
      const ids = new Set(s.starredSongIds);
      let songs = s.starredSongs;
      if (isStarred) {
        ids.delete(song.id);
        songs = songs.filter((sg) => sg.id !== song.id);
      } else {
        ids.add(song.id);
        songs = [song, ...songs];
      }
      return { starredSongIds: ids, starredSongs: songs };
    });
  },

  toggleStarAlbum: async (creds, album) => {
    const isStarred = get().starredAlbumIds.has(album.id);
    try {
      if (isStarred) {
        await subsonicApi.unstar(creds, { albumId: album.id });
      } else {
        await subsonicApi.star(creds, { albumId: album.id });
      }
    } catch (err) {
      showError(isStarred ? "Couldn't remove album from Your Library" : "Couldn't save album to Your Library", err);
      return;
    }
    set((s) => {
      const ids = new Set(s.starredAlbumIds);
      let albums = s.starredAlbums;
      if (isStarred) {
        ids.delete(album.id);
        albums = albums.filter((al) => al.id !== album.id);
      } else {
        ids.add(album.id);
        albums = [album, ...albums];
      }
      return { starredAlbumIds: ids, starredAlbums: albums };
    });
  },
}));
