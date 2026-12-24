import TrackList from "../components/TrackList";
import { useCredentials } from "../hooks/useCredentials";
import { useOfflineStore } from "../store/offlineStore";

export default function Downloads() {
  const credentials = useCredentials();
  const tracks = useOfflineStore((s) => s.tracks);
  const download = useOfflineStore((s) => s.download);

  const all = Object.values(tracks);
  const songs = all.filter((t) => t.status === "downloaded").map((t) => t.song);
  const unfinished = all.filter((t) => t.status !== "downloaded");

  return (
    <div className="px-6 pb-8 pt-6 sm:px-8">
      <h1 className="text-2xl font-bold text-text-primary">Downloads</h1>
      <p className="mb-6 mt-1 text-sm text-text-subtle">
        Saved on this computer. These play even when the server can't be reached.
      </p>

      {unfinished.length > 0 && (
        <ul className="mb-6 space-y-2" aria-live="polite">
          {unfinished.map(({ song, status, error }) => (
            <li key={song.id} className="flex items-center gap-4 rounded-md bg-panel-raised px-4 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate text-text-primary">{song.title}</span>
              {status === "downloading" ? (
                <span className="text-text-subtle">Downloading…</span>
              ) : (
                <>
                  <span className="truncate text-red-400">{error}</span>
                  <button
                    type="button"
                    onClick={() => download(credentials, song).catch(() => {})}
                    className="font-semibold text-spotify-green hover:underline"
                  >
                    Retry
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {songs.length > 0 ? (
        <TrackList songs={songs} showAlbum showAlbumCover />
      ) : (
        <p className="text-text-subtle">
          Nothing downloaded yet. Use the download button on an album or playlist, or the ⋯ menu next
          to a song.
        </p>
      )}
    </div>
  );
}
