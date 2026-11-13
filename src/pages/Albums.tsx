import { useEffect, useState, useMemo } from "react";
import { useCredentials } from "../hooks/useCredentials";
import { subsonicApi } from "../api/subsonic";
import type { SubsonicAlbum } from "../types/subsonic";
import AlbumCard from "../components/AlbumCard";
import AlbumSortControl from "../components/AlbumSortControl";
import { sortAlbums, type AlbumSortKey, type SortDirection } from "../utils/sortAlbums";

const PAGE_SIZE = 500;
const MAX_PAGES = 20; // safety cap: up to 10,000 albums

export default function Albums() {
  const credentials = useCredentials();
  const [albums, setAlbums] = useState<SubsonicAlbum[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<AlbumSortKey>("album");
  const [direction, setDirection] = useState<SortDirection>("asc");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setAlbums([]);

    (async () => {
      try {
        const all: SubsonicAlbum[] = [];
        for (let page = 0; page < MAX_PAGES; page++) {
          const batch = await subsonicApi.getAlbumList2(
            credentials,
            "alphabeticalByName",
            PAGE_SIZE,
            page * PAGE_SIZE,
          );
          all.push(...batch);
          if (batch.length < PAGE_SIZE) break;
        }
        if (!cancelled) setAlbums(all);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load albums");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [credentials]);

  const sortedAlbums = useMemo(
    () => sortAlbums(albums, sortKey, direction),
    [albums, sortKey, direction]
  );

  return (
    <div className="px-6 pb-8 pt-6 sm:px-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-text-primary">Albums</h1>
        {!loading && albums.length > 0 && (
          <AlbumSortControl
            sortKey={sortKey}
            direction={direction}
            onChangeKey={setSortKey}
            onToggleDirection={() => setDirection((d) => (d === "asc" ? "desc" : "asc"))}
          />
        )}
      </div>

      {error && (
        <p className="mb-6 rounded-md bg-red-500/10 px-4 py-3 text-sm text-red-400">{error}</p>
      )}

      {loading ? (
        <div className="flex flex-wrap gap-4">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="w-[170px] animate-pulse rounded-md bg-panel-raised p-3">
              <div className="mb-3 aspect-square w-full rounded-md bg-panel-hover" />
              <div className="mb-1 h-3 w-3/4 rounded bg-panel-hover" />
              <div className="h-3 w-1/2 rounded bg-panel-hover" />
            </div>
          ))}
        </div>
      ) : sortedAlbums.length === 0 ? (
        <p className="text-text-subtle">No albums found in your library.</p>
      ) : (
        <div className="flex flex-wrap gap-4">
          {sortedAlbums.map((album) => (
            <AlbumCard key={album.id} album={album} />
          ))}
        </div>
      )}
    </div>
  );
}
