import { useCredentials } from "../hooks/useCredentials";
import { getCoverArtUrl } from "../api/subsonic";
import { usePlayerStore } from "../store/playerStore";
import { useLibraryStore } from "../store/libraryStore";
import CoverImage from "./CoverImage";
import RangeSlider from "./RangeSlider";
import { formatDuration } from "../utils/format";
import { SlidersVertical } from "lucide-react";
import { useEqStore } from "../store/eqStore";
import { isAndroidTauriApp, isTauriApp } from "../utils/platformFetch";
import {
  PlayIcon,
  PauseIcon,
  PrevIcon,
  NextIcon,
  ShuffleIcon,
  RepeatIcon,
  RepeatOneIcon,
  QueueIcon,
  HeartIcon,
  VolumeIcon,
} from "./icons";

export default function PlayerBar() {
  const credentials = useCredentials();
  const currentTrack = usePlayerStore((s) =>
    s.currentIndex >= 0 ? s.queue[s.currentIndex] : undefined,
  );
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const next = usePlayerStore((s) => s.next);
  const prev = usePlayerStore((s) => s.prev);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const repeat = usePlayerStore((s) => s.repeat);
  const cycleRepeat = usePlayerStore((s) => s.cycleRepeat);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const requestSeek = usePlayerStore((s) => s.requestSeek);
  const volume = usePlayerStore((s) => s.volume);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const isQueueOpen = usePlayerStore((s) => s.isQueueOpen);
  const toggleQueuePanel = usePlayerStore((s) => s.toggleQueuePanel);
  const toggleNowPlayingView = usePlayerStore((s) => s.toggleNowPlayingView);
  const isEqOpen = useEqStore((s) => s.isOpen);
  const eqEnabled = useEqStore((s) => s.enabled);
  const toggleEq = useEqStore((s) => s.toggleOpen);
  const closeEq = useEqStore((s) => s.close);

  // The queue and equalizer share the right-hand side; opening one closes the other.
  function handleToggleQueue() {
    if (!isQueueOpen) closeEq();
    toggleQueuePanel();
  }
  function handleToggleEq() {
    if (!isEqOpen && isQueueOpen) toggleQueuePanel();
    toggleEq();
  }

  const starredSongIds = useLibraryStore((s) => s.starredSongIds);
  const toggleStarSong = useLibraryStore((s) => s.toggleStarSong);

  const isStarred = currentTrack ? starredSongIds.has(currentTrack.id) : false;

  return (
    <footer className="grid h-[90px] shrink-0 grid-cols-3 items-center gap-4 border-t border-border bg-panel px-4 max-md:h-16 max-md:grid-cols-[1fr_auto] max-md:px-3">
      {/* Now playing */}
      <div className="flex min-w-0 items-center gap-3">
        {currentTrack ? (
          <>
            <button
              type="button"
              onClick={toggleNowPlayingView}
              className="shrink-0 transition hover:opacity-80"
              aria-label="Open full-screen player"
              title="Open full-screen player"
            >
              <CoverImage
                src={getCoverArtUrl(credentials, currentTrack.coverArt, 80)}
                alt={currentTrack.album ?? currentTrack.title}
                className="h-14 w-14 max-md:h-11 max-md:w-11"
                rounded="sm"
              />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-text-primary">{currentTrack.title}</p>
              <p className="truncate text-xs text-text-subtle">{currentTrack.artist}</p>
            </div>
            <button
              type="button"
              onClick={() => toggleStarSong(credentials, currentTrack)}
              className={`ml-1 shrink-0 rounded-full p-1 transition hover:scale-110 max-md:hidden ${
                isStarred ? "text-spotify-green" : "text-text-faint hover:text-text-primary"
              }`}
              aria-label={isStarred ? "Unstar" : "Star"}
              title={isStarred ? "Remove from Your Library" : "Save to Your Library"}
            >
              <HeartIcon filled={isStarred} />
            </button>
          </>
        ) : (
          <div className="h-14" />
        )}
      </div>

      {/* Transport + seek */}
      <div className="flex flex-col items-center gap-1.5 max-md:flex-row max-md:gap-3">
        <div className="flex items-center gap-5 max-md:gap-3">
          <IconButton
            active={shuffle}
            onClick={toggleShuffle}
            label="Shuffle"
            title="Shuffle"
          >
            <ShuffleIcon />
          </IconButton>
          <IconButton onClick={prev} label="Previous" title="Previous">
            <PrevIcon />
          </IconButton>
          <button
            type="button"
            onClick={togglePlay}
            disabled={!currentTrack}
            style={{ background: "var(--color-text-primary)", color: "var(--color-app-bg)" }}
            className="flex h-8 w-8 items-center justify-center rounded-full transition hover:scale-105 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label={isPlaying ? "Pause" : "Play"}
          >
            {isPlaying ? <PauseIcon /> : <PlayIcon />}
          </button>
          <IconButton onClick={() => next(false)} label="Next" title="Next">
            <NextIcon />
          </IconButton>
          <IconButton
            active={repeat !== "off"}
            onClick={cycleRepeat}
            label="Repeat"
            title={`Repeat: ${repeat}`}
          >
            {repeat === "one" ? <RepeatOneIcon /> : <RepeatIcon />}
          </IconButton>
        </div>
        <div className="flex w-full max-w-xl items-center gap-2 text-xs text-text-faint max-md:hidden">
          <span className="w-10 text-right">{formatDuration(currentTime)}</span>
          <RangeSlider
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(currentTime, duration || 0)}
            onCommit={requestSeek}
            disabled={!currentTrack}
            className="flex-1"
            ariaLabel="Seek"
          />
          <span className="w-10">{formatDuration(duration)}</span>
        </div>
      </div>

      {/* Volume + queue */}
      <div className="flex items-center justify-end gap-3 max-md:hidden">
        {/* The equalizer runs in mpv, so it only exists in the desktop app. */}
        {isTauriApp() && !isAndroidTauriApp() && (
          <IconButton
            active={isEqOpen || eqEnabled}
            onClick={handleToggleEq}
            label="Equalizer"
            title={eqEnabled ? "Equalizer (on)" : "Equalizer (off)"}
          >
            <SlidersVertical className="h-4 w-4" />
          </IconButton>
        )}
        <IconButton
          active={isQueueOpen}
          onClick={handleToggleQueue}
          label="Queue"
          title="Queue"
        >
          <QueueIcon />
        </IconButton>
        <VolumeIcon volume={volume} />
        <RangeSlider
          min={0}
          max={1}
          step={0.01}
          value={volume}
          onChange={setVolume}
          className="w-24"
          ariaLabel="Volume"
        />
      </div>
    </footer>
  );
}

function IconButton({
  children,
  onClick,
  active,
  label,
  title,
}: {
  children: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  label: string;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={label}
      className={`flex h-7 w-7 items-center justify-center transition hover:scale-110 ${
        active ? "text-spotify-green" : "text-text-subtle hover:text-text-primary"
      }`}
    >
      {children}
    </button>
  );
}
