import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useCredentials } from "../hooks/useCredentials";
import { getCoverArtUrl, subsonicApi } from "../api/subsonic";
import type { SubsonicAlbumWithSongs } from "../types/subsonic";
import CoverImage from "../components/CoverImage";
import TrackList from "../components/TrackList";
import BackButton from "../components/BackButton";
import DownloadAllButton from "../components/DownloadAllButton";
import { PlayIcon, ShuffleIcon, HeartIcon } from "../components/icons";
import { Download } from "lucide-react";
import { usePlayerStore } from "../store/playerStore";
import { useLibraryStore } from "../store/libraryStore";
import { formatDuration } from "../utils/format";
import { useOfflineStore } from "../store/offlineStore";
import { isAndroidTauriApp } from "../utils/platformFetch";

export default function AlbumView() {
  const { id } = useParams<{ id: string }>();
  const credentials = useCredentials();
  const navigate = useNavigate();
  const playQueue = usePlayerStore((s) => s.playQueue);
  const playShuffled = usePlayerStore((s) => s.playShuffled);
  const starredAlbumIds = useLibraryStore((s) => s.starredAlbumIds);
  const toggleStarAlbum = useLibraryStore((s) => s.toggleStarAlbum);
  const downloadAll = useOfflineStore((s) => s.downloadAll);

  const [album, setAlbum] = useState<SubsonicAlbumWithSongs | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    subsonicApi
      .getAlbum(credentials, id)
      .then((a) => {
        if (!cancelled) setAlbum(a);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load album");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, credentials]);

  if (loading) {
    return <div className="p-8 text-text-subtle">Loading album…</div>;
  }
  if (error || !album) {
    return <div className="p-8 text-red-400">{error ?? "Album not found."}</div>;
  }

  const songs = album.song ?? [];
  const isStarred = starredAlbumIds.has(album.id);

  function handlePlay() {
    if (songs.length) playQueue(songs, 0);
  }
  function handleShuffle() {
    playShuffled(songs);
  }

  return (
    <div className="relative pb-8">
      <BackButton />
      <div className="flex flex-col gap-6 bg-gradient-to-b from-panel-hover to-app-bg p-6 sm:flex-row sm:items-end sm:p-8">
        <CoverImage
          src={getCoverArtUrl(credentials, album.coverArt, 400)}
          alt={album.name}
          className="h-48 w-48 shrink-0 shadow-2xl sm:h-56 sm:w-56"
          rounded="sm"
        />
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase text-text-subtle">Album</p>
          <h1 className="mb-3 mt-1 truncate text-3xl font-bold text-text-primary sm:text-5xl">
            {album.name}
          </h1>
          <button
            type="button"
            onClick={() => album.artistId && navigate(`/artist/${album.artistId}`)}
            className="text-sm font-semibold text-text-primary hover:underline"
          >
            {album.artist}
          </button>
          <span className="text-sm text-text-subtle">
            {" • "}
            {album.year ? `${album.year} • ` : ""}
            {album.songCount} songs, {formatDuration(album.duration)}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-4 px-6 py-6 sm:px-8">
        <button
          type="button"
          onClick={handlePlay}
          disabled={songs.length === 0}
          className="flex h-14 w-14 items-center justify-center rounded-full bg-spotify-green text-black transition hover:scale-105 disabled:opacity-40"
          aria-label="Play"
        >
          <PlayIcon className="h-6 w-6" />
        </button>
        {isAndroidTauriApp() && (
          <button
            type="button"
            onClick={() => downloadAll(credentials, songs)}
            disabled={songs.length === 0}
            className="flex h-10 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold text-text-subtle transition hover:border-text-primary hover:text-text-primary disabled:opacity-40"
          >
            <Download className="h-5 w-5" /> Download album
          </button>
        )}
        <button
          type="button"
          onClick={handleShuffle}
          disabled={songs.length === 0}
          className="flex h-10 w-10 items-center justify-center rounded-full text-text-subtle transition hover:text-text-primary disabled:opacity-40"
          aria-label="Shuffle play"
          title="Shuffle play"
        >
          <ShuffleIcon className="h-6 w-6" />
        </button>
        <button
          type="button"
          onClick={() => toggleStarAlbum(credentials, album)}
          className={`flex h-10 w-10 items-center justify-center transition hover:scale-110 ${
            isStarred ? "text-spotify-green" : "text-text-subtle hover:text-text-primary"
          }`}
          aria-label={isStarred ? "Unstar album" : "Star album"}
        >
          <HeartIcon filled={isStarred} className="h-7 w-7" />
        </button>
        <DownloadAllButton songs={songs} />
      </div>

      <div className="px-6 sm:px-8">
        <TrackList songs={songs} showArtist={false} />
      </div>
    </div>
  );
}
