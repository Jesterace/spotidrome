import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useCredentials } from "../hooks/useCredentials";
import { getCoverArtUrl, subsonicApi } from "../api/subsonic";
import type { SubsonicArtistDetail } from "../types/subsonic";
import CoverImage from "../components/CoverImage";
import AlbumCard from "../components/AlbumCard";
import BackButton from "../components/BackButton";
import ArtistAbout from "../components/ArtistAbout";
import AlbumSortControl from "../components/AlbumSortControl";
import { sortAlbums, type AlbumSortKey, type SortDirection } from "../utils/sortAlbums";

export default function ArtistView() {
  const { id } = useParams<{ id: string }>();
  const credentials = useCredentials();

  const [artist, setArtist] = useState<SubsonicArtistDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<AlbumSortKey>("year");
  const [direction, setDirection] = useState<SortDirection>("asc");

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    subsonicApi
      .getArtist(credentials, id)
      .then((a) => {
        if (!cancelled) setArtist(a);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load artist");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, credentials]);

  if (loading) {
    return <div className="p-8 text-text-subtle">Loading artist…</div>;
  }
  if (error || !artist) {
    return <div className="p-8 text-red-400">{error ?? "Artist not found."}</div>;
  }

  const albums = sortAlbums(artist.album ?? [], sortKey, direction);

  return (
    <div className="relative pb-8">
      <BackButton />
      <div className="flex flex-col items-center gap-6 bg-gradient-to-b from-panel-hover to-app-bg p-8 sm:flex-row sm:items-end">
        <CoverImage
          src={getCoverArtUrl(credentials, artist.coverArt, 400)}
          alt={artist.name}
          className="h-48 w-48 shrink-0 shadow-2xl"
          rounded="full"
        />
        <div className="min-w-0 text-center sm:text-left">
          <p className="text-xs font-semibold uppercase text-text-subtle">Artist</p>
          <h1 className="mt-1 truncate text-3xl font-bold text-text-primary sm:text-5xl">
            {artist.name}
          </h1>
          <p className="mt-2 text-sm text-text-subtle">{artist.albumCount ?? albums.length} albums</p>
        </div>
      </div>

      <div className="px-6 pt-6 sm:px-8">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold text-text-primary">Discography</h2>
          {albums.length > 0 && (
            <AlbumSortControl
              sortKey={sortKey}
              direction={direction}
              onChangeKey={setSortKey}
              onToggleDirection={() => setDirection((d) => (d === "asc" ? "desc" : "asc"))}
            />
          )}
        </div>
        {albums.length === 0 ? (
          <p className="text-text-subtle">No albums found for this artist.</p>
        ) : (
          <div className="flex flex-wrap gap-4">
            {albums.map((album) => (
              <AlbumCard key={album.id} album={album} subtitle="year" />
            ))}
          </div>
        )}
      </div>

      <ArtistAbout artistId={artist.id} />
    </div>
  );
}
