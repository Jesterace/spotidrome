import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search as SearchIcon } from "lucide-react";
import { useCredentials } from "../hooks/useCredentials";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { subsonicApi, getCoverArtUrl } from "../api/subsonic";
import type { SubsonicSearchResult3 } from "../types/subsonic";
import CoverImage from "../components/CoverImage";
import { formatDuration } from "../utils/format";
import { usePlayerStore } from "../store/playerStore";

export default function Search() {
  const credentials = useCredentials();
  const navigate = useNavigate();
  const playQueue = usePlayerStore((s) => s.playQueue);
  const [query, setQuery] = useState("");
  const debounced = useDebouncedValue(query.trim(), 300);
  const [results, setResults] = useState<SubsonicSearchResult3>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!debounced) {
      setResults({});
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    subsonicApi
      .search3(credentials, debounced)
      .then((res) => {
        if (!cancelled) setResults(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Search failed");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, credentials]);

  const songs = results.song ?? [];
  const albums = results.album ?? [];
  const artists = results.artist ?? [];
  const hasAny = songs.length + albums.length + artists.length > 0;

  return (
    <div className="px-6 pb-8 pt-6 sm:px-8">
      <div className="mb-6 max-w-lg">
        <div className="flex items-center gap-3 rounded-full bg-panel-raised px-4 py-3 focus-within:ring-2 focus-within:ring-text-primary">
          <SearchIcon className="h-5 w-5 shrink-0 text-text-subtle" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="What do you want to listen to?"
            className="w-full bg-transparent text-sm text-text-primary outline-none placeholder:text-text-subtle"
          />
        </div>
      </div>

      {error && (
        <p className="mb-6 rounded-md bg-red-500/10 px-4 py-3 text-sm text-red-400">{error}</p>
      )}

      {!debounced && (
        <p className="text-text-subtle">Search your library by song, album, or artist.</p>
      )}

      {debounced && loading && <p className="text-text-subtle">Searching…</p>}

      {debounced && !loading && !error && !hasAny && (
        <p className="text-text-subtle">No results found for "{debounced}".</p>
      )}

      {artists.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-xl font-bold text-text-primary">Artists</h2>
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
              </button>
            ))}
          </div>
        </section>
      )}

      {albums.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-xl font-bold text-text-primary">Albums</h2>
          <div className="flex flex-wrap gap-4">
            {albums.map((album) => (
              <button
                key={album.id}
                type="button"
                onClick={() => navigate(`/album/${album.id}`)}
                className="w-[160px] rounded-md bg-panel-raised p-3 text-left transition hover:bg-panel-hover"
              >
                <CoverImage
                  src={getCoverArtUrl(credentials, album.coverArt, 200)}
                  alt={album.name}
                  className="mb-2 aspect-square w-full"
                  rounded="md"
                />
                <p className="line-clamp-1 text-sm font-semibold text-text-primary">{album.name}</p>
                <p className="line-clamp-1 text-xs text-text-subtle">{album.artist}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {songs.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-bold text-text-primary">Songs</h2>
          <div className="flex flex-col">
            {songs.map((song, i) => (
              <button
                key={song.id}
                type="button"
                onClick={() => playQueue(songs, i)}
                className="group flex items-center gap-3 rounded-md px-3 py-2 text-left transition hover:bg-panel-hover"
              >
                <CoverImage
                  src={getCoverArtUrl(credentials, song.coverArt, 80)}
                  alt={song.title}
                  className="h-10 w-10 shrink-0"
                  rounded="sm"
                />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-1 text-sm font-medium text-text-primary">{song.title}</p>
                  <p className="line-clamp-1 text-xs text-text-subtle">
                    {song.artist} {song.album ? `• ${song.album}` : ""}
                  </p>
                </div>
                <span className="shrink-0 text-xs text-text-faint">
                  {formatDuration(song.duration)}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
