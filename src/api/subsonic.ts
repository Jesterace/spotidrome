import { downloadProfile, type DownloadQuality } from "../utils/downloadQuality";
import { md5 } from "js-md5";
import { getPlatformFetch } from "../utils/platformFetch";
import type {
  AlbumListType,
  SubsonicAlbumList2,
  SubsonicAlbumWithSongs,
  SubsonicArtistDetail,
  SubsonicArtistInfo2,
  SubsonicArtists,
  SubsonicPlaylist,
  SubsonicPlaylistWithSongs,
  SubsonicResponseEnvelope,
  SubsonicSearchResult3,
  SubsonicStarred2,
  SubsonicStructuredLyrics,
} from "../types/subsonic";

const API_VERSION = "1.16.1";
const CLIENT_NAME = "SpotiDrome";

export interface SubsonicCredentials {
  serverUrl: string;
  username: string;
  password: string;
}

export class SubsonicApiError extends Error {
  code?: number;
  constructor(message: string, code?: number) {
    super(message);
    this.name = "SubsonicApiError";
    this.code = code;
  }
}

function randomSalt(length = 16): string {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let out = "";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  for (let i = 0; i < length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

/**
 * Base path prefixed to every /rest/* request.
 *
 * - In dev (`npm run dev`) we always use a relative path so requests go to
 *   the Vite dev server, which proxies /rest/* to NAVIDROME_PROXY_TARGET
 *   (see vite.config.ts) — this sidesteps CORS entirely while developing.
 * - In a production build we hit the configured serverUrl directly. The
 *   intended deployment is a reverse proxy serving the built SPA and
 *   forwarding /rest/* to Navidrome from the *same* public origin, in which
 *   case serverUrl === the app's own origin and requests are same-origin.
 *   If instead Navidrome is on a different origin than where this app is
 *   hosted, Navidrome must have CORS enabled for that origin.
 */
function basePath(creds: SubsonicCredentials): string {
  if (import.meta.env.DEV) return "";
  return creds.serverUrl.replace(/\/+$/, "");
}

function authParams(creds: SubsonicCredentials): URLSearchParams {
  const salt = randomSalt();
  const token = md5(creds.password + salt);
  return new URLSearchParams({
    u: creds.username,
    t: token,
    s: salt,
    v: API_VERSION,
    c: CLIENT_NAME,
    f: "json",
  });
}

async function request<T extends Record<string, unknown>>(
  creds: SubsonicCredentials,
  endpoint: string,
  params: Record<string, string | number | boolean | string[] | undefined> = {},
): Promise<T> {
  const query = authParams(creds);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const v of value) query.append(key, String(v));
    } else {
      query.append(key, String(value));
    }
  }

  const url = `${basePath(creds)}/rest/${endpoint}.view?${query.toString()}`;
  let res: Response;
  try {
    const platformFetch = await getPlatformFetch();
    res = await platformFetch(url);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new SubsonicApiError(
      `Could not reach the Navidrome server (${reason}). Check the server URL and your network connection.`,
    );
  }

  if (!res.ok) {
    throw new SubsonicApiError(`Server returned HTTP ${res.status}`);
  }

  let json: SubsonicResponseEnvelope<T>;
  try {
    json = await res.json();
  } catch {
    throw new SubsonicApiError("Server returned an invalid response.");
  }

  const envelope = json["subsonic-response"];
  if (!envelope || envelope.status === "failed") {
    throw new SubsonicApiError(
      envelope?.error?.message ?? "Unknown Subsonic API error",
      envelope?.error?.code,
    );
  }

  return envelope as unknown as T;
}

// Media URLs (cover art, streams) reuse one salt/token per login so the same
// image or track always gets the same URL. A fresh salt on every render would
// make <img> tags re-download cover art each time the player bar updates.
let mediaAuthCache: { key: string; params: URLSearchParams } | null = null;

function mediaAuthParams(creds: SubsonicCredentials): URLSearchParams {
  const key = `${creds.username}\u0000${creds.password}`;
  if (!mediaAuthCache || mediaAuthCache.key !== key) {
    mediaAuthCache = { key, params: authParams(creds) };
  }
  return new URLSearchParams(mediaAuthCache.params);
}

/** Build a direct (non-JSON) media URL, e.g. for <img> / <audio> src. */
function mediaUrl(
  creds: SubsonicCredentials,
  endpoint: string,
  params: Record<string, string | number | undefined> = {},
  direct = false,
): string {
  const query = mediaAuthParams(creds);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    query.append(key, String(value));
  }
  const base = direct ? creds.serverUrl.replace(/\/+$/, "") : basePath(creds);
  return `${base}/rest/${endpoint}.view?${query.toString()}`;
}

export function getCoverArtUrl(
  creds: SubsonicCredentials,
  coverArt: string | undefined,
  size = 300,
): string | undefined {
  if (!coverArt) return undefined;
  return mediaUrl(creds, "getCoverArt", { id: coverArt, size });
}

/** Absolute cover-art URL for native code (MPRIS, notifications), even in dev. */
export function getDirectCoverArtUrl(
  creds: SubsonicCredentials,
  coverArt: string | undefined,
  size = 300,
): string | undefined {
  if (!coverArt) return undefined;
  return mediaUrl(creds, "getCoverArt", { id: coverArt, size }, true);
}

export function getStreamUrl(
  creds: SubsonicCredentials,
  songId: string,
): string {
  return mediaUrl(creds, "stream", { id: songId });
}

/** An absolute URL for native players that cannot use the Vite/browser proxy. */
export function getDirectStreamUrl(
  creds: SubsonicCredentials,
  songId: string,
): string {
  return mediaUrl(creds, "stream", { id: songId }, true);
}

/** Original downloads bypass transcoding; smaller copies use the complete stream. */
export function getDirectDownloadUrl(
  creds: SubsonicCredentials,
  songId: string,
  quality: DownloadQuality = "original",
): string {
  const profile = downloadProfile(quality);
  return mediaUrl(creds, profile.endpoint, { id: songId, ...profile.params }, true);
}

export const subsonicApi = {
  async ping(creds: SubsonicCredentials): Promise<void> {
    await request(creds, "ping");
  },

  async getAlbumList2(
    creds: SubsonicCredentials,
    type: AlbumListType,
    size = 20,
    offset = 0,
  ) {
    const data = await request<{ albumList2: SubsonicAlbumList2 }>(
      creds,
      "getAlbumList2",
      { type, size, offset },
    );
    return data.albumList2?.album ?? [];
  },

  async getArtists(creds: SubsonicCredentials) {
    const data = await request<{ artists: SubsonicArtists }>(
      creds,
      "getArtists",
    );
    return data.artists;
  },

  async getArtist(creds: SubsonicCredentials, id: string) {
    const data = await request<{ artist: SubsonicArtistDetail }>(
      creds,
      "getArtist",
      { id },
    );
    return data.artist;
  },

  /**
   * Bio + similar artists. By default similar artists are limited to ones in
   * the library; includeNotPresent adds ones you don't have (name only).
   */
  async getArtistInfo2(creds: SubsonicCredentials, id: string, includeNotPresent = false) {
    const data = await request<{ artistInfo2: SubsonicArtistInfo2 }>(
      creds,
      "getArtistInfo2",
      { id, count: 20, includeNotPresent },
    );
    return data.artistInfo2 ?? {};
  },

  async getAlbum(creds: SubsonicCredentials, id: string) {
    const data = await request<{ album: SubsonicAlbumWithSongs }>(
      creds,
      "getAlbum",
      { id },
    );
    return data.album;
  },

  async getLyricsBySongId(creds: SubsonicCredentials, songId: string) {
    const data = await request<{ lyricsList: { structuredLyrics?: SubsonicStructuredLyrics[] } }>(
      creds,
      "getLyricsBySongId",
      { id: songId },
    );
    return data.lyricsList?.structuredLyrics ?? [];
  },

  async search3(creds: SubsonicCredentials, query: string) {
    const data = await request<{ searchResult3: SubsonicSearchResult3 }>(
      creds,
      "search3",
      { query, artistCount: 20, albumCount: 20, songCount: 40 },
    );
    return data.searchResult3 ?? {};
  },

  async getPlaylists(creds: SubsonicCredentials) {
    const data = await request<{ playlists: { playlist: SubsonicPlaylist[] } }>(
      creds,
      "getPlaylists",
    );
    return data.playlists?.playlist ?? [];
  },

  async getPlaylist(creds: SubsonicCredentials, id: string) {
    const data = await request<{ playlist: SubsonicPlaylistWithSongs }>(
      creds,
      "getPlaylist",
      { id },
    );
    return data.playlist;
  },

  async createPlaylist(
    creds: SubsonicCredentials,
    name: string,
    songIds?: string[],
  ) {
    const data = await request<{ playlist: SubsonicPlaylistWithSongs }>(
      creds,
      "createPlaylist",
      { name, songId: songIds },
    );
    return data.playlist;
  },

  async updatePlaylist(
    creds: SubsonicCredentials,
    playlistId: string,
    opts: {
      name?: string;
      comment?: string;
      public?: boolean;
      songIdsToAdd?: string[];
      songIndexesToRemove?: number[];
    } = {},
  ) {
    await request(creds, "updatePlaylist", {
      playlistId,
      name: opts.name,
      comment: opts.comment,
      public: opts.public,
      songIdToAdd: opts.songIdsToAdd,
      songIndexToRemove: opts.songIndexesToRemove?.map(String),
    });
  },

  async deletePlaylist(creds: SubsonicCredentials, id: string) {
    await request(creds, "deletePlaylist", { id });
  },

  async star(
    creds: SubsonicCredentials,
    opts: { id?: string; albumId?: string; artistId?: string },
  ) {
    await request(creds, "star", opts);
  },

  async unstar(
    creds: SubsonicCredentials,
    opts: { id?: string; albumId?: string; artistId?: string },
  ) {
    await request(creds, "unstar", opts);
  },

  async getStarred2(creds: SubsonicCredentials) {
    const data = await request<{ starred2: SubsonicStarred2 }>(
      creds,
      "getStarred2",
    );
    return data.starred2 ?? {};
  },

  async scrobble(
    creds: SubsonicCredentials,
    id: string,
    submission: boolean,
  ) {
    await request(creds, "scrobble", { id, submission, time: Date.now() });
  },
};
