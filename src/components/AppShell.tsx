import { AutoDownloadLiked } from "./LikedDownloads";
import { useEffect } from "react";
import { Outlet } from "react-router-dom";
import Sidebar from "./Sidebar";
import PlayerBar from "./PlayerBar";
import QueuePanel from "./QueuePanel";
import EqualizerPanel from "./EqualizerPanel";
import NowPlayingView from "./NowPlayingView";
import AudioEngine from "./AudioEngine";
import Toasts from "./Toasts";
import { useCredentials } from "../hooks/useCredentials";
import { useLibraryStore } from "../store/libraryStore";
import { useKeyboardShortcuts } from "../hooks/useKeyboardShortcuts";
import MobileNav from "./MobileNav";

export default function AppShell() {
  const credentials = useCredentials();
  const loadStarred = useLibraryStore((s) => s.loadStarred);
  useKeyboardShortcuts();

  useEffect(() => {
    loadStarred(credentials).catch(() => {});
  }, [credentials, loadStarred]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-app-bg">
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="relative min-w-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
        <QueuePanel />
        <EqualizerPanel />
      </div>
      <PlayerBar />
      <MobileNav />
      <NowPlayingView />
      <AudioEngine />
      <AutoDownloadLiked />
      <Toasts />
    </div>
  );
}
