import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCredentials } from "../hooks/useCredentials";
import { getCoverArtUrl, subsonicApi } from "../api/subsonic";
import type { SubsonicArtistIndexEntry } from "../types/subsonic";
import CoverImage from "../components/CoverImage";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

type IndexedArtist = {
  artist: SubsonicArtistIndexEntry;
  indexLetter?: string;
};

export default function Artists() {
  const credentials = useCredentials();
  const navigate = useNavigate();
  const [artists, setArtists] = useState<IndexedArtist[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    subsonicApi
      .getArtists(credentials)
      .then((res) => {
        if (cancelled) return;
        const flat = res.index.flatMap((group) => {
          const letter = group.name.trim().toUpperCase();
          const indexLetter = ALPHABET.includes(letter) ? letter : undefined;

          return group.artist.map((artist, index) => ({
            artist,
            indexLetter: index === 0 ? indexLetter : undefined,
          }));
        });
        setArtists(flat);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load artists");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [credentials]);

  const availableLetters = new Set(
    artists.flatMap(({ indexLetter }) => (indexLetter ? [indexLetter] : [])),
  );

  const jumpToLetter = (letter: string) => {
    document.getElementById(`artists-${letter}`)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };

  return (
    <div className="px-6 pb-8 pt-6 sm:px-8">
      <h1 className="mb-6 text-2xl font-bold text-text-primary">Artists</h1>

      {error && (
        <p className="mb-6 rounded-md bg-red-500/10 px-4 py-3 text-sm text-red-400">{error}</p>
      )}

      {loading ? (
        <div className="flex flex-wrap gap-4">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="flex w-[140px] animate-pulse flex-col items-center gap-2 p-3">
              <div className="h-28 w-28 rounded-full bg-panel-hover" />
              <div className="h-3 w-20 rounded bg-panel-hover" />
            </div>
          ))}
        </div>
      ) : artists.length === 0 ? (
        <p className="text-text-subtle">No artists found in your library.</p>
      ) : (
        <div className="flex items-start">
          <div className="flex min-w-0 flex-1 flex-wrap gap-4">
            {artists.map(({ artist, indexLetter }) => (
              <button
                id={indexLetter ? `artists-${indexLetter}` : undefined}
                key={artist.id}
                type="button"
                onClick={() => navigate(`/artist/${artist.id}`)}
                className="flex w-[140px] scroll-mt-4 flex-col items-center gap-2 rounded-md p-3 text-center transition hover:bg-panel-hover"
              >
                <CoverImage
                  src={getCoverArtUrl(credentials, artist.coverArt, 200)}
                  alt={artist.name}
                  className="h-28 w-28"
                  rounded="full"
                />
                <p className="line-clamp-1 text-sm font-medium text-text-primary">{artist.name}</p>
                {artist.albumCount !== undefined && (
                  <p className="text-xs text-text-faint">
                    {artist.albumCount} album{artist.albumCount === 1 ? "" : "s"}
                  </p>
                )}
              </button>
            ))}
          </div>

          <nav
            aria-label="Artist alphabet"
            className="sticky top-1/2 ml-2 grid h-[min(32rem,calc(100vh-8rem))] shrink-0 -translate-y-1/2 grid-rows-[repeat(26,minmax(0,1fr))] py-1"
          >
            {ALPHABET.map((letter) => {
              const available = availableLetters.has(letter);

              return (
                <button
                  key={letter}
                  type="button"
                  disabled={!available}
                  onClick={() => jumpToLetter(letter)}
                  aria-label={`Jump to artists indexed under ${letter}`}
                  className="flex min-h-3 w-6 items-center justify-center rounded text-[11px] font-semibold leading-none text-text-subtle transition hover:bg-panel-hover hover:text-text-primary disabled:cursor-default disabled:text-text-faint/35 disabled:hover:bg-transparent"
                >
                  {letter}
                </button>
              );
            })}
          </nav>
        </div>
      )}
    </div>
  );
}
