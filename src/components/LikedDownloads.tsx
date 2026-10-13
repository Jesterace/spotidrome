import { useEffect } from "react";
import { useAuthStore } from "../store/authStore";
import { useSettingsStore } from "../store/settingsStore";
import { useLibraryStore } from "../store/libraryStore";
import { useLikedDownloadsStore } from "../store/likedDownloadsStore";
import { isTauriApp } from "../utils/platformFetch";

const supported = () => isTauriApp() && /Android/i.test(navigator.userAgent);

export function AutoDownloadLiked() {
  const credentials = useAuthStore(s => s.credentials);
  const enabled = useSettingsStore(s => s.autoDownloadLiked);
  const wifiOnly = useSettingsStore(s => s.wifiOnlyDownloads);
  const liked = useLibraryStore(s => s.starredSongs);
  useEffect(() => {
    if (!supported() || !credentials || !enabled) return;
    const run = () => {
      if (document.visibilityState !== "hidden") {
        void useLikedDownloadsStore.getState().run(credentials, true);
      }
    };
    run();
    const timer = window.setInterval(run, 60000);
    window.addEventListener("online", run);
    document.addEventListener("visibilitychange", run);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", run);
      document.removeEventListener("visibilitychange", run);
    };
  }, [credentials, enabled, wifiOnly, liked]);
  return null;
}

export default function LikedDownloads() {
  const credentials = useAuthStore(s => s.credentials);
  const progress = useLikedDownloadsStore();
  if (!supported() || !credentials) return null;
  return <div className="mb-5 rounded-lg bg-panel-raised p-3">
    <button type="button" disabled={progress.running} className="min-h-11 text-spotify-green disabled:opacity-50"
      onClick={() => void progress.run(credentials)}>Download Liked Songs</button>
    <p className="text-xs text-text-subtle">Wi-Fi only by default; allow cellular in Settings. Saved songs stay downloaded when unliked. Keep the app open while downloading.</p>
    <div role="status" aria-live="polite" className="mt-2 text-sm">
      {(progress.running || progress.total > 0) && <>
        <p>{progress.completed} of {progress.total} songs available offline · {progress.failed} failed</p>
        {progress.total > 0 && <progress aria-label="Liked Songs download progress" max={progress.total} value={progress.completed + progress.failed} />}
        {progress.running && <p>{progress.current}</p>}
      </>}
      {progress.error && <p>{progress.error} Retry with Download Liked Songs or the individual Retry button.</p>}
    </div>
  </div>;
}
