import { isTauriApp } from "../utils/platformFetch";

// Minimal Lidarr API client (API v1, authenticated with the X-Api-Key header).
// Desktop app only: Lidarr doesn't send CORS headers, so requests go through
// Tauri's native HTTP client, which also works in `tauri dev`.

export interface LidarrConnection {
  url: string;
  apiKey: string;
}

export interface LidarrRootFolder {
  id: number;
  path: string;
}

export interface LidarrProfile {
  id: number;
  name: string;
}

/** An artist as returned by Lidarr's lookup / artist list (only the fields we use). */
export interface LidarrArtist {
  id?: number;
  artistName: string;
  foreignArtistId: string;
  [key: string]: unknown;
}

export interface LidarrAddDefaults {
  rootFolderPath: string;
  qualityProfileId: number;
  metadataProfileId: number;
}

export class LidarrError extends Error {}

async function getFetch(): Promise<typeof fetch> {
  if (isTauriApp()) {
    const { fetch: tauriFetch } = await import("@tauri-apps/plugin-http");
    return tauriFetch as unknown as typeof fetch;
  }
  return globalThis.fetch.bind(globalThis);
}

async function call<T>(conn: LidarrConnection, path: string, init: RequestInit = {}): Promise<T> {
  const doFetch = await getFetch();
  let res: Response;
  try {
    res = await doFetch(`${conn.url.replace(/\/+$/, "")}/api/v1${path}`, {
      ...init,
      headers: {
        "X-Api-Key": conn.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new LidarrError(
      `Couldn't reach Lidarr (${reason}). Check the address, and that you're on the same network.`,
    );
  }
  if (res.status === 401) throw new LidarrError("Lidarr rejected the API key.");
  if (!res.ok) {
    let detail = "";
    try {
      const body = (await res.json()) as unknown;
      if (Array.isArray(body) && body[0]?.errorMessage) detail = `: ${body[0].errorMessage}`;
      else if (body && typeof body === "object" && "message" in body) detail = `: ${String((body as { message: unknown }).message)}`;
    } catch {
      // no JSON body
    }
    throw new LidarrError(`Lidarr returned HTTP ${res.status}${detail}`);
  }
  return (await res.json()) as T;
}

/** Lower-case, accents and punctuation removed, leading "the" dropped. */
export function normalizeArtistName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^the /, "");
}

/** The lookup result whose name matches exactly (after normalising), if any. */
export function pickExactMatch(results: LidarrArtist[], name: string): LidarrArtist | undefined {
  const wanted = normalizeArtistName(name);
  return results.find((r) => normalizeArtistName(r.artistName) === wanted);
}

/**
 * The request body for adding an artist: Lidarr's own lookup result plus
 * our settings. Monitors future releases only and does NOT search for (i.e.
 * download) existing albums.
 */
export function buildAddArtistBody(artist: LidarrArtist, defaults: LidarrAddDefaults) {
  return {
    ...artist,
    rootFolderPath: defaults.rootFolderPath,
    qualityProfileId: defaults.qualityProfileId,
    metadataProfileId: defaults.metadataProfileId,
    monitored: true,
    monitorNewItems: "new",
    addOptions: { monitor: "future", searchForMissingAlbums: false },
  };
}

/** Link to Lidarr's own "add artist" search page, for when we aren't sure. */
export function lidarrSearchPageUrl(url: string, name: string): string {
  return `${url.replace(/\/+$/, "")}/add/search?term=${encodeURIComponent(name)}`;
}

export const lidarrApi = {
  status: (conn: LidarrConnection) => call<{ version: string }>(conn, "/system/status"),
  rootFolders: (conn: LidarrConnection) => call<LidarrRootFolder[]>(conn, "/rootfolder"),
  qualityProfiles: (conn: LidarrConnection) => call<LidarrProfile[]>(conn, "/qualityprofile"),
  metadataProfiles: (conn: LidarrConnection) => call<LidarrProfile[]>(conn, "/metadataprofile"),
  artists: (conn: LidarrConnection) => call<LidarrArtist[]>(conn, "/artist"),
  lookup: (conn: LidarrConnection, term: string) =>
    call<LidarrArtist[]>(conn, `/artist/lookup?term=${encodeURIComponent(term)}`),
  addArtist: (conn: LidarrConnection, artist: LidarrArtist, defaults: LidarrAddDefaults) =>
    call<LidarrArtist>(conn, "/artist", {
      method: "POST",
      body: JSON.stringify(buildAddArtistBody(artist, defaults)),
    }),
};
