import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useCredentials } from "../hooks/useCredentials";
import { getCoverArtUrl, subsonicApi } from "../api/subsonic";
import type { SubsonicPlaylistWithSongs } from "../types/subsonic";
import CoverImage from "../components/CoverImage";
import TrackList from "../components/TrackList";
import BackButton from "../components/BackButton";
import DownloadAllButton from "../components/DownloadAllButton";
import { PlayIcon, ShuffleIcon } from "../components/icons";
import { usePlayerStore } from "../store/playerStore";
import { usePlaylistStore } from "../store/playlistStore";
import { formatDuration } from "../utils/format";
import { Download } from "lucide-react";
import { useOfflineStore } from "../store/offlineStore";
import { isAndroidTauriApp } from "../utils/platformFetch";
import { showError } from "../store/toastStore";

export default function PlaylistView() {
  const { id } = useParams<{ id: string }>();
  const credentials = useCredentials();
  const navigate = useNavigate();
  const playQueue = usePlayerStore((s) => s.playQueue);
  const playShuffled = usePlayerStore((s) => s.playShuffled);
  const removePlaylist = usePlaylistStore((s) => s.deletePlaylist);
  const downloadAll = useOfflineStore((s) => s.downloadAll);

  const [playlist, setPlaylist] = useState<SubsonicPlaylistWithSongs | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!id) return;
    setLoading(true);
    setError(null);
    subsonicApi
      .getPlaylist(credentials, id)
      .then(setPlaylist)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load playlist"))
      .finally(() => setLoading(false));
  }, [id, credentials]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleRemoveSong(index: number) {
    if (!id) return;
    try {
      await subsonicApi.updatePlaylist(credentials, id, { songIndexesToRemove: [index] });
    } catch (err) {
      showError("Couldn't remove the song from this playlist", err);
      return;
    }
    load();
  }

  async function handleDeletePlaylist() {
    if (!id) return;
    if (!confirm("Delete this playlist? This can't be undone.")) return;
    try {
      await removePlaylist(credentials, id);
    } catch (err) {
      showError("Couldn't delete the playlist", err);
      return;
    }
    navigate("/library");
  }

  if (loading) {
    return <div className="p-8 text-text-subtle">Loading playlist…</div>;
  }
  if (error || !playlist) {
    return <div className="p-8 text-red-400">{error ?? "Playlist not found."}</div>;
  }

  const songs = playlist.entry ?? [];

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
          src={getCoverArtUrl(credentials, playlist.coverArt, 400)}
          alt={playlist.name}
          className="h-48 w-48 shrink-0 shadow-2xl"
          rounded="sm"
        />
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase text-text-subtle">Playlist</p>
          <h1 className="mb-3 mt-1 truncate text-3xl font-bold text-text-primary sm:text-5xl">
            {playlist.name}
          </h1>
          <span className="text-sm text-text-subtle">
            {playlist.songCount} songs, {formatDuration(playlist.duration)}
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
            <Download className="h-5 w-5" /> Download playlist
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
        <DownloadAllButton songs={songs} />
        <button
          type="button"
          onClick={handleDeletePlaylist}
          className="ml-auto rounded-full border border-border px-4 py-2 text-xs font-semibold text-text-subtle transition hover:border-red-400 hover:text-red-400"
        >
          Delete playlist
        </button>
      </div>

      <div className="px-6 sm:px-8">
        <TrackList
          songs={songs}
          showAlbum
          extraMenuItems={(_song, index) => [
            { label: "Remove from this playlist", onClick: () => handleRemoveSong(index) },
          ]}
        />
      </div>
    </div>
  );
}
