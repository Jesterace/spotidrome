import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCredentials } from "../hooks/useCredentials";
import { getCoverArtUrl } from "../api/subsonic";
import { usePlayerStore } from "../store/playerStore";
import { useLibraryStore } from "../store/libraryStore";
import CoverImage from "./CoverImage";
import LyricsPanel from "./LyricsPanel";
import RangeSlider from "./RangeSlider";
import { formatDuration } from "../utils/format";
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
  ChevronDownIcon,
  LyricsIcon,
} from "./icons";

export default function NowPlayingView() {
  const credentials = useCredentials();
  const navigate = useNavigate();

  const isOpen = usePlayerStore((s) => s.isNowPlayingOpen);
  const close = usePlayerStore((s) => s.closeNowPlayingView);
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

  const starredSongIds = useLibraryStore((s) => s.starredSongIds);
  const toggleStarSong = useLibraryStore((s) => s.toggleStarSong);

  const [showLyrics, setShowLyrics] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, close]);

  if (!isOpen || !currentTrack) return null;

  const isStarred = starredSongIds.has(currentTrack.id);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-gradient-to-b from-panel-hover to-app-bg">
      <div className="flex items-center justify-between px-6 py-4">
        <button
          type="button"
          onClick={close}
          className="flex h-9 w-9 items-center justify-center rounded-full text-text-subtle transition hover:text-text-primary"
          aria-label="Close full-screen player"
        >
          <ChevronDownIcon className="h-6 w-6" />
        </button>
        <span className="text-xs font-semibold uppercase tracking-wide text-text-subtle">
          Now Playing
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowLyrics((v) => !v)}
            className={`flex h-9 w-9 items-center justify-center rounded-full transition hover:text-text-primary ${
              showLyrics ? "text-spotify-green" : "text-text-subtle"
            }`}
            aria-label="Toggle lyrics"
            title="Lyrics"
          >
            <LyricsIcon className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={toggleQueuePanel}
            className={`flex h-9 w-9 items-center justify-center rounded-full transition hover:text-text-primary ${
              isQueueOpen ? "text-spotify-green" : "text-text-subtle"
            }`}
            aria-label="Toggle queue"
            title="Queue"
          >
            <QueueIcon className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-8 overflow-y-auto px-6 pb-8">
        {showLyrics ? (
          <LyricsPanel
            songId={currentTrack.id}
            title={currentTrack.title}
            artist={currentTrack.artist ?? ""}
            album={currentTrack.album}
            duration={currentTrack.duration}
            currentTime={currentTime}
            onSeek={requestSeek}
            className="aspect-square w-full max-w-[420px] rounded-md bg-black/20"
          />
        ) : (
          <CoverImage
            src={getCoverArtUrl(credentials, currentTrack.coverArt, 600)}
            alt={currentTrack.album ?? currentTrack.title}
            className="aspect-square w-full max-w-[420px] shadow-2xl"
            rounded="md"
          />
        )}

        <div className="flex w-full max-w-[420px] items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold text-text-primary">{currentTrack.title}</h1>
            <button
              type="button"
              onClick={() => {
                if (currentTrack.artistId) {
                  close();
                  navigate(`/artist/${currentTrack.artistId}`);
                }
              }}
              className="truncate text-sm text-text-subtle hover:text-text-primary hover:underline"
            >
              {currentTrack.artist}
            </button>
          </div>
          <button
            type="button"
            onClick={() => toggleStarSong(credentials, currentTrack)}
            className={`shrink-0 rounded-full p-1 transition hover:scale-110 ${
              isStarred ? "text-spotify-green" : "text-text-faint hover:text-text-primary"
            }`}
            aria-label={isStarred ? "Unstar" : "Star"}
          >
            <HeartIcon filled={isStarred} className="h-6 w-6" />
          </button>
        </div>

        <div className="flex w-full max-w-[420px] flex-col gap-2">
          <RangeSlider
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(currentTime, duration || 0)}
            onCommit={requestSeek}
            className="w-full"
            ariaLabel="Seek"
          />
          <div className="flex justify-between text-xs text-text-faint">
            <span>{formatDuration(currentTime)}</span>
            <span>{formatDuration(duration)}</span>
          </div>
        </div>

        <div className="flex items-center gap-8">
          <button
            type="button"
            onClick={toggleShuffle}
            className={`transition hover:scale-110 ${shuffle ? "text-spotify-green" : "text-text-subtle hover:text-text-primary"}`}
            aria-label="Shuffle"
            title="Shuffle"
          >
            <ShuffleIcon className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={prev}
            className="text-text-subtle transition hover:scale-110 hover:text-text-primary"
            aria-label="Previous"
          >
            <PrevIcon className="h-7 w-7" />
          </button>
          <button
            type="button"
            onClick={togglePlay}
            style={{ background: "var(--color-text-primary)", color: "var(--color-app-bg)" }}
            className="flex h-14 w-14 items-center justify-center rounded-full transition hover:scale-105"
            aria-label={isPlaying ? "Pause" : "Play"}
          >
            {isPlaying ? <PauseIcon className="h-6 w-6" /> : <PlayIcon className="h-6 w-6" />}
          </button>
          <button
            type="button"
            onClick={() => next(false)}
            className="text-text-subtle transition hover:scale-110 hover:text-text-primary"
            aria-label="Next"
          >
            <NextIcon className="h-7 w-7" />
          </button>
          <button
            type="button"
            onClick={cycleRepeat}
            className={`transition hover:scale-110 ${repeat !== "off" ? "text-spotify-green" : "text-text-subtle hover:text-text-primary"}`}
            aria-label="Repeat"
            title={`Repeat: ${repeat}`}
          >
            {repeat === "one" ? (
              <RepeatOneIcon className="h-5 w-5" />
            ) : (
              <RepeatIcon className="h-5 w-5" />
            )}
          </button>
        </div>

        <div className="flex w-full max-w-[420px] items-center gap-3">
          <VolumeIcon volume={volume} className="h-4 w-4 shrink-0" />
          <RangeSlider
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={setVolume}
            className="flex-1"
            ariaLabel="Volume"
          />
        </div>
      </div>
    </div>
  );
}
