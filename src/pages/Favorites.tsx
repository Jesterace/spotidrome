import LikedDownloads from "../components/LikedDownloads";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCredentials } from "../hooks/useCredentials";
import { useLibraryStore } from "../store/libraryStore";
import { getCoverArtUrl } from "../api/subsonic";
import CoverImage from "../components/CoverImage";
import TrackList from "../components/TrackList";
import AlbumSortControl from "../components/AlbumSortControl";
import { sortAlbums, type AlbumSortKey, type SortDirection } from "../utils/sortAlbums";

export default function Favorites() {
  const credentials = useCredentials();
  const navigate = useNavigate();
  const { starredAlbums, starredSongs, loaded, loadStarred } = useLibraryStore();
  const [sortKey, setSortKey] = useState<AlbumSortKey>("artist");
  const [direction, setDirection] = useState<SortDirection>("asc");

  useEffect(() => {
    if (!loaded) loadStarred(credentials).catch(() => {});
  }, [credentials, loaded, loadStarred]);

  const nothingSaved = starredAlbums.length === 0 && starredSongs.length === 0;
  const sortedAlbums = useMemo(
    () => sortAlbums(starredAlbums, sortKey, direction),
    [starredAlbums, sortKey, direction]
  );

  return (
    <div className="px-6 pb-8 pt-6 sm:px-8">
      <h1 className="mb-6 text-2xl font-bold text-text-primary">Favorites</h1>

      <LikedDownloads />
      {nothingSaved && (
        <p className="text-text-subtle">
          Nothing starred yet. Tap the heart on a song or album to save it here.
        </p>
      )}

      {starredAlbums.length > 0 && (
        <section className="mb-8">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xl font-bold text-text-primary">Liked Albums</h2>
            <AlbumSortControl
              sortKey={sortKey}
              direction={direction}
              onChangeKey={setSortKey}
              onToggleDirection={() => setDirection((d) => (d === "asc" ? "desc" : "asc"))}
            />
          </div>
          <div className="flex flex-wrap gap-4">
            {sortedAlbums.map((album) => (
              <button
                key={album.id}
                type="button"
                onClick={() => navigate(`/album/${album.id}`)}
                className="w-[170px] rounded-md bg-panel-raised p-3 text-left transition hover:bg-panel-hover"
              >
                <CoverImage
                  src={getCoverArtUrl(credentials, album.coverArt, 300)}
                  alt={album.name}
                  className="mb-3 aspect-square w-full"
                  rounded="md"
                />
                <p className="line-clamp-1 text-sm font-semibold text-text-primary">{album.name}</p>
                <p className="line-clamp-1 mt-1 text-xs text-text-subtle">{album.artist}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {starredSongs.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-bold text-text-primary">Liked Songs</h2>
          <TrackList songs={starredSongs} showAlbumCover showAlbum />
        </section>
      )}
    </div>
  );
}
