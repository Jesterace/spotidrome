// LRCLIB (https://lrclib.net) is a free, open lyrics database with a public,
// CORS-enabled API intended for direct client use — no API key required.

const LRCLIB_BASE = "https://lrclib.net/api";

export interface LrcLibResult {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string;
  duration: number;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

interface LookupParams {
  trackName: string;
  artistName: string;
  albumName?: string;
  durationSeconds?: number;
}

async function getExact(params: LookupParams): Promise<LrcLibResult | null> {
  if (!params.durationSeconds) return null;
  const query = new URLSearchParams({
    track_name: params.trackName,
    artist_name: params.artistName,
    duration: String(Math.round(params.durationSeconds)),
  });
  if (params.albumName) query.set("album_name", params.albumName);

  try {
    const res = await fetch(`${LRCLIB_BASE}/get?${query.toString()}`);
    if (!res.ok) return null;
    return (await res.json()) as LrcLibResult;
  } catch {
    return null;
  }
}

async function search(params: LookupParams): Promise<LrcLibResult[]> {
  const query = new URLSearchParams({
    track_name: params.trackName,
    artist_name: params.artistName,
  });
  if (params.albumName) query.set("album_name", params.albumName);

  try {
    const res = await fetch(`${LRCLIB_BASE}/search?${query.toString()}`);
    if (!res.ok) return [];
    return (await res.json()) as LrcLibResult[];
  } catch {
    return [];
  }
}

/** Looks up lyrics on LRCLIB: exact duration match first, then a fuzzy search fallback. */
export async function fetchLrcLibLyrics(params: LookupParams): Promise<LrcLibResult | null> {
  const exact = await getExact(params);
  if (exact) return exact;

  const results = await search(params);
  if (results.length === 0) return null;

  if (params.durationSeconds) {
    const closeMatch = results.find(
      (r) => Math.abs(r.duration - params.durationSeconds!) <= 2,
    );
    if (closeMatch) return closeMatch;
  }
  return results[0];
}

/** Parses standard LRC-format synced lyrics (`[mm:ss.xx] line text`) into timed lines. */
export function parseLrc(lrc: string): { start: number; value: string }[] {
  const lineRe = /^\[(\d{2}):(\d{2})(?:[.:](\d{1,3}))?\](.*)$/;
  const lines: { start: number; value: string }[] = [];

  for (const raw of lrc.split(/\r?\n/)) {
    const match = raw.match(lineRe);
    if (!match) continue;
    const [, minStr, secStr, fracStr, text] = match;
    const minutes = parseInt(minStr, 10);
    const seconds = parseInt(secStr, 10);
    const millis = parseInt((fracStr ?? "0").padEnd(3, "0"), 10);
    lines.push({
      start: minutes * 60000 + seconds * 1000 + millis,
      value: text.trim(),
    });
  }
  return lines;
}
