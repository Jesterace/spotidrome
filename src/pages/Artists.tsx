import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCredentials } from "../hooks/useCredentials";
import { getCoverArtUrl, subsonicApi } from "../api/subsonic";
import type { SubsonicArtistIndexEntry } from "../types/subsonic";
import CoverImage from "../components/CoverImage";

export default function Artists() {
  const credentials = useCredentials();
  const navigate = useNavigate();
  const [artists, setArtists] = useState<SubsonicArtistIndexEntry[]>([]);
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
        const flat = res.index.flatMap((group) => group.artist);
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
        <div className="flex flex-wrap gap-4">
          {artists.map((artist) => (
            <button
              key={artist.id}
              type="button"
              onClick={() => navigate(`/artist/${artist.id}`)}
              className="flex w-[140px] flex-col items-center gap-2 rounded-md p-3 text-center transition hover:bg-panel-hover"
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
      )}
    </div>
  );
}
