import { useState } from "react";
import { X, GripVertical } from "lucide-react";
import { usePlayerStore } from "../store/playerStore";
import { useCredentials } from "../hooks/useCredentials";
import { getCoverArtUrl } from "../api/subsonic";
import CoverImage from "./CoverImage";
import { formatDuration } from "../utils/format";

export default function QueuePanel() {
  const credentials = useCredentials();
  const isQueueOpen = usePlayerStore((s) => s.isQueueOpen);
  const isNowPlayingOpen = usePlayerStore((s) => s.isNowPlayingOpen);
  const queue = usePlayerStore((s) => s.queue);
  const currentIndex = usePlayerStore((s) => s.currentIndex);
  const jumpTo = usePlayerStore((s) => s.jumpTo);
  const removeFromQueue = usePlayerStore((s) => s.removeFromQueue);
  const reorderQueue = usePlayerStore((s) => s.reorderQueue);
  const toggleQueuePanel = usePlayerStore((s) => s.toggleQueuePanel);

  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  if (!isQueueOpen) return null;

  const upcoming = queue.slice(currentIndex + 1);
  const current = currentIndex >= 0 ? queue[currentIndex] : undefined;

  function handleDrop(targetIndex: number) {
    if (dragIndex !== null && dragIndex !== targetIndex) {
      reorderQueue(dragIndex, targetIndex);
    }
    setDragIndex(null);
    setOverIndex(null);
  }

  return (
    <aside
      className={`flex h-full w-80 shrink-0 flex-col gap-3 overflow-y-auto bg-panel p-4 shadow-2xl ${
        isNowPlayingOpen
          ? "fixed right-0 top-0 z-[60]"
          : "max-lg:absolute max-lg:right-0 max-lg:top-0 max-lg:z-20 max-lg:h-full"
      }`}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-text-primary">Queue</h2>
        <button
          type="button"
          onClick={toggleQueuePanel}
          className="rounded-full p-1 text-text-subtle hover:text-text-primary"
          aria-label="Close queue"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {current && (
        <div>
          <h3 className="mb-2 text-sm font-semibold text-text-subtle">Now playing</h3>
          <QueueRow
            song={current}
            active
            coverUrl={getCoverArtUrl(credentials, current.coverArt, 80)}
          />
        </div>
      )}

      <div className="flex-1">
        <h3 className="mb-2 text-sm font-semibold text-text-subtle">Next up</h3>
        {upcoming.length === 0 && (
          <p className="text-sm text-text-faint">Queue is empty.</p>
        )}
        <div className="flex flex-col gap-1">
          {upcoming.map((song, i) => {
            const absoluteIndex = currentIndex + 1 + i;
            return (
              <div
                key={song.queueId}
                draggable
                onDragStart={() => setDragIndex(absoluteIndex)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOverIndex(absoluteIndex);
                }}
                onDrop={() => handleDrop(absoluteIndex)}
                onDragEnd={() => {
                  setDragIndex(null);
                  setOverIndex(null);
                }}
                className={`rounded-md ${overIndex === absoluteIndex ? "outline outline-1 outline-spotify-green" : ""}`}
              >
                <QueueRow
                  song={song}
                  coverUrl={getCoverArtUrl(credentials, song.coverArt, 80)}
                  onClick={() => jumpTo(absoluteIndex)}
                  onRemove={() => removeFromQueue(song.queueId)}
                  draggable
                />
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}

function QueueRow({
  song,
  coverUrl,
  active,
  onClick,
  onRemove,
  draggable,
}: {
  song: { title: string; artist?: string; duration?: number };
  coverUrl: string | undefined;
  active?: boolean;
  onClick?: () => void;
  onRemove?: () => void;
  draggable?: boolean;
}) {
  return (
    <div
      className={`group flex items-center gap-3 rounded-md p-2 transition ${
        active ? "bg-panel-hover" : "hover:bg-panel-hover"
      } ${onClick ? "cursor-pointer" : ""}`}
      onClick={onClick}
    >
      {draggable && (
        <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-text-faint opacity-0 group-hover:opacity-100" />
      )}
      <CoverImage src={coverUrl} alt={song.title} className="h-10 w-10 shrink-0" rounded="sm" />
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm font-medium ${active ? "text-spotify-green" : "text-text-primary"}`}>
          {song.title}
        </p>
        <p className="truncate text-xs text-text-subtle">{song.artist}</p>
      </div>
      <span className="shrink-0 text-xs text-text-faint">{formatDuration(song.duration)}</span>
      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="shrink-0 rounded-full p-1 text-text-faint opacity-0 hover:text-text-primary group-hover:opacity-100"
          aria-label="Remove from queue"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
