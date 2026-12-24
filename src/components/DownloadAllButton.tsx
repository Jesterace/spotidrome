import { Download, LoaderCircle } from "lucide-react";
import { useCredentials } from "../hooks/useCredentials";
import { useOfflineStore } from "../store/offlineStore";
import { showError, showInfo } from "../store/toastStore";
import type { SubsonicSong } from "../types/subsonic";
import { isDesktopTauriApp } from "../utils/platformFetch";

/** Saves a whole album or playlist to this computer (desktop app only). */
export default function DownloadAllButton({ songs }: { songs: SubsonicSong[] }) {
  const credentials = useCredentials();
  const tracks = useOfflineStore((s) => s.tracks);
  const downloadAll = useOfflineStore((s) => s.downloadAll);

  if (!isDesktopTauriApp()) return null;

  const busy = songs.some((song) => tracks[song.id]?.status === "downloading");
  const done = songs.length > 0 && songs.every((song) => tracks[song.id]?.status === "downloaded");
  const label = done ? "All songs downloaded" : busy ? "Downloading…" : "Download all songs";

  async function handleClick() {
    const failed = await downloadAll(credentials, songs);
    if (failed > 0) showError(`${failed} of ${songs.length} songs couldn't be downloaded`, null);
    else showInfo("Download finished");
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={songs.length === 0 || busy || done}
      className={`flex h-10 w-10 items-center justify-center rounded-full transition ${
        done ? "text-spotify-green" : "text-text-subtle hover:text-text-primary"
      }`}
      aria-label={label}
      title={label}
    >
      {busy ? <LoaderCircle className="h-6 w-6 animate-spin" /> : <Download className="h-6 w-6" />}
    </button>
  );
}
