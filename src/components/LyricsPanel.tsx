import { useEffect, useRef, useState } from "react";
import { useCredentials } from "../hooks/useCredentials";
import { subsonicApi } from "../api/subsonic";
import { fetchLrcLibLyrics, parseLrc } from "../api/lrclib";

interface LyricsLine {
  start?: number;
  value: string;
}

interface LyricsData {
  synced: boolean;
  offsetSec: number;
  lines: LyricsLine[];
  instrumental?: boolean;
  source: "navidrome" | "lrclib";
}

interface LyricsPanelProps {
  songId: string;
  title: string;
  artist: string;
  album?: string;
  duration?: number;
  currentTime: number;
  onSeek: (seconds: number) => void;
  className?: string;
}

async function loadLyrics(
  songId: string,
  title: string,
  artist: string,
  album: string | undefined,
  duration: number | undefined,
  credentials: Parameters<typeof subsonicApi.getLyricsBySongId>[0],
): Promise<LyricsData | null> {
  try {
    const navidromeList = await subsonicApi.getLyricsBySongId(credentials, songId);
    const best = navidromeList.find((l) => l.synced) ?? navidromeList[0];
    if (best?.line?.length) {
      return {
        synced: Boolean(best.synced) && best.line.some((l) => l.start !== undefined),
        offsetSec: (best.offset ?? 0) / 1000,
        lines: best.line,
        source: "navidrome",
      };
    }
  } catch {
    // fall through to LRCLIB
  }

  const lrclib = await fetchLrcLibLyrics({
    trackName: title,
    artistName: artist,
    albumName: album,
    durationSeconds: duration,
  });
  if (!lrclib) return null;
  if (lrclib.instrumental) {
    return { synced: false, offsetSec: 0, lines: [], instrumental: true, source: "lrclib" };
  }
  if (lrclib.syncedLyrics) {
    return {
      synced: true,
      offsetSec: 0,
      lines: parseLrc(lrclib.syncedLyrics),
      source: "lrclib",
    };
  }
  if (lrclib.plainLyrics) {
    return {
      synced: false,
      offsetSec: 0,
      lines: lrclib.plainLyrics.split(/\r?\n/).map((value) => ({ value })),
      source: "lrclib",
    };
  }
  return null;
}

export default function LyricsPanel({
  songId,
  title,
  artist,
  album,
  duration,
  currentTime,
  onSeek,
  className = "",
}: LyricsPanelProps) {
  const credentials = useCredentials();
  const [lyrics, setLyrics] = useState<LyricsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const lineRefs = useRef<(HTMLElement | null)[]>([]);
  const activeIndexRef = useRef(-1);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    setLyrics(null);

    loadLyrics(songId, title, artist, album, duration, credentials)
      .then((result) => {
        if (!cancelled) setLyrics(result);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [credentials, songId, title, artist, album, duration]);

  const synced = lyrics?.synced && lyrics.lines.some((l) => l.start !== undefined);

  let activeIndex = -1;
  if (synced && lyrics) {
    for (let i = 0; i < lyrics.lines.length; i++) {
      const startSec = (lyrics.lines[i].start ?? 0) / 1000 + lyrics.offsetSec;
      if (startSec <= currentTime) activeIndex = i;
      else break;
    }
  }

  useEffect(() => {
    if (synced && activeIndex !== activeIndexRef.current) {
      activeIndexRef.current = activeIndex;
      lineRefs.current[activeIndex]?.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [activeIndex, synced]);

  if (loading) {
    return (
      <div className={`flex items-center justify-center text-sm text-text-subtle ${className}`}>
        Loading lyrics…
      </div>
    );
  }

  if (error || !lyrics) {
    return (
      <div className={`flex items-center justify-center text-sm text-text-subtle ${className}`}>
        No lyrics found for this track.
      </div>
    );
  }

  if (lyrics.instrumental) {
    return (
      <div className={`flex items-center justify-center text-sm text-text-subtle ${className}`}>
        Instrumental track.
      </div>
    );
  }

  return (
    <div className={`overflow-y-auto ${className}`}>
      <div className="flex flex-col gap-3 px-2 py-6 text-center">
        {lyrics.lines.map((line, i) => {
          const seekTime =
            synced && line.start !== undefined
              ? Math.max(0, line.start / 1000 + lyrics.offsetSec)
              : undefined;
          const className = `text-lg font-semibold transition-colors ${
            synced
              ? i === activeIndex
                ? "text-text-primary"
                : "text-text-faint"
              : "text-text-primary"
          }`;

          if (seekTime !== undefined) {
            return (
              <button
                key={i}
                ref={(el) => {
                  lineRefs.current[i] = el;
                }}
                type="button"
                onClick={() => onSeek(seekTime)}
                className={`${className} w-full cursor-pointer rounded px-2 py-1 hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-spotify-green`}
                title="Seek to this lyric"
                aria-label={line.value ? `Seek to ${line.value}` : "Seek to lyric timestamp"}
              >
                {line.value || " "}
              </button>
            );
          }

          return (
            <p
              key={i}
              ref={(el) => {
                lineRefs.current[i] = el;
              }}
              className={className}
            >
              {line.value || " "}
            </p>
          );
        })}
      </div>
    </div>
  );
}
