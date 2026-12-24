import LikedDownloads from "../components/LikedDownloads";
import { useCredentials } from "../hooks/useCredentials";
import { Download } from "lucide-react";
import TrackList from "../components/TrackList";
import { useOfflineStore } from "../store/offlineStore";
import { isDesktopTauriApp } from "../utils/platformFetch";

export default function Downloads() {
  const credentials = useCredentials();
  const download = useOfflineStore((state) => state.download);
  const tracks = useOfflineStore((state) => state.tracks);
  const songs = Object.values(tracks)
    .filter((track) => track.status === "downloaded" && track.song)
    .map((track) => track.song!);

  return (
    <div className="p-5 pb-10 sm:p-8">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-spotify-green text-black">
          <Download className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Downloads</h1>
          <p className="text-sm text-text-subtle">Available with no network connection</p>
        </div>
      </div>
      <LikedDownloads />
      <div className="mb-4 space-y-3" aria-live="polite">
        {Object.entries(tracks).filter(([, track]) => track.status !== "downloaded").map(([id, track]) => (
          <div key={id} className="rounded-lg bg-panel-raised p-3 text-sm">
            <p>{track.song?.title ?? "Track"}: {track.status === "downloading" ? "Downloading…" : "Download failed"}</p>
            {track.error && <p className="mt-1 text-text-subtle">{track.error}</p>}
            {track.status === "failed" && track.song && <button type="button" className="mt-2 min-h-11 text-spotify-green" onClick={() => download(credentials, track.song!).catch(() => {})}>Retry download</button>}
          </div>
        ))}
      </div>
      {songs.length === 0 && isDesktopTauriApp() ? (
        <p className="text-text-subtle">
          Nothing downloaded yet. Use the download button on an album or playlist, or next to a song.
        </p>
      ) : (
        <TrackList songs={songs} showAlbum showAlbumCover />
      )}
    </div>
  );
}
