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

const LEADING_STAMP_RE = /^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/;
const OFFSET_TAG_RE = /^\[offset:\s*([+-]?\d+)\s*\]/i;
/** Per-word timing from "enhanced" LRC, e.g. `<00:12.34>`. */
const WORD_STAMP_RE = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;

/**
 * Parses LRC-format synced lyrics into timed lines (start in milliseconds),
 * sorted by time. Handles:
 * - `[mm:ss.xx] text` lines (minutes may be 1-3 digits),
 * - several timestamps sharing one line (`[00:12.00][01:30.00] chorus`),
 * - an `[offset:±ms]` tag (positive = lyrics appear sooner), and
 * - per-word `<mm:ss.xx>` stamps, which are stripped from the text.
 */
export function parseLrc(lrc: string): { start: number; value: string }[] {
  const lines: { start: number; value: string }[] = [];
  let offsetMs = 0;

  for (const raw of lrc.split(/\r?\n/)) {
    let rest = raw.trim();

    const offset = rest.match(OFFSET_TAG_RE);
    if (offset) {
      offsetMs = parseInt(offset[1], 10);
      continue;
    }

    const starts: number[] = [];
    let match: RegExpExecArray | null;
    while ((match = LEADING_STAMP_RE.exec(rest))) {
      const [stamp, minStr, secStr, fracStr] = match;
      const minutes = parseInt(minStr, 10);
      const seconds = parseInt(secStr, 10);
      const millis = parseInt((fracStr ?? "0").padEnd(3, "0"), 10);
      starts.push(minutes * 60000 + seconds * 1000 + millis);
      rest = rest.slice(stamp.length);
    }
    if (starts.length === 0) continue; // metadata tags like [ar:...] or blank lines

    const value = rest.replace(WORD_STAMP_RE, "").trim();
    for (const start of starts) lines.push({ start, value });
  }

  lines.sort((a, b) => a.start - b.start);
  return lines.map((line) => ({ start: Math.max(0, line.start - offsetMs), value: line.value }));
}
