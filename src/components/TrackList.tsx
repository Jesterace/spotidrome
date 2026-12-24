import { DOWNLOAD_QUALITIES } from "../utils/downloadQuality";
import { useEffect, useRef, useState } from "react";
import { Play, AudioLines, MoreHorizontal, Clock, Download, Check, LoaderCircle } from "lucide-react";
import { useCredentials } from "../hooks/useCredentials";
import { getCoverArtUrl, subsonicApi } from "../api/subsonic";
import { usePlayerStore } from "../store/playerStore";
import { useLibraryStore } from "../store/libraryStore";
import { usePlaylistStore } from "../store/playlistStore";
import CoverImage from "./CoverImage";
import { HeartIcon } from "./icons";
import { formatDuration } from "../utils/format";
import type { SubsonicSong } from "../types/subsonic";
import { useOfflineStore } from "../store/offlineStore";
import { isDesktopTauriApp, isTauriApp } from "../utils/platformFetch";
import { showError, showInfo } from "../store/toastStore";

interface TrackListProps {
  songs: SubsonicSong[];
  /** Full ordered queue to hand off to the player; defaults to `songs`. */
  queueSongs?: SubsonicSong[];
  showAlbumCover?: boolean;
  showArtist?: boolean;
  showAlbum?: boolean;
  extraMenuItems?: (song: SubsonicSong, index: number) => { label: string; onClick: () => void }[];
}

export default function TrackList({
  songs,
  queueSongs,
  showAlbumCover = false,
  showArtist = true,
  showAlbum = false,
  extraMenuItems,
}: TrackListProps) {
  const credentials = useCredentials();
  const playQueue = usePlayerStore((s) => s.playQueue);
  const addToQueue = usePlayerStore((s) => s.addToQueue);
  const currentTrack = usePlayerStore((s) =>
    s.currentIndex >= 0 ? s.queue[s.currentIndex] : undefined,
  );
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const starredSongIds = useLibraryStore((s) => s.starredSongIds);
  const toggleStarSong = useLibraryStore((s) => s.toggleStarSong);
  const { playlists, loaded, loadPlaylists } = usePlaylistStore();
  const offlineTracks = useOfflineStore((s) => s.tracks);

  const [openMenuIndex, setOpenMenuIndex] = useState<number | null>(null);
  const [submenuOpen, setSubmenuOpen] = useState(false);
  const [menuOpensUp, setMenuOpensUp] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!loaded) loadPlaylists(credentials).catch(console.error);
  }, [credentials, loaded, loadPlaylists]);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenuIndex(null);
        setSubmenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  function handlePlay(index: number) {
    playQueue(queueSongs ?? songs, index);
  }

  async function handleAddToPlaylist(playlistId: string, playlistName: string, song: SubsonicSong) {
    setOpenMenuIndex(null);
    setSubmenuOpen(false);
    try {
      await subsonicApi.updatePlaylist(credentials, playlistId, { songIdsToAdd: [song.id] });
      showInfo(`Added to ${playlistName}`);
    } catch (err) {
      showError(`Couldn't add to ${playlistName}`, err);
    }
  }

  async function toggleDownload(song: SubsonicSong) {
    setOpenMenuIndex(null);
    const { tracks, download, remove } = useOfflineStore.getState();
    const downloaded = tracks[song.id]?.status === "downloaded";
    try {
      await (downloaded ? remove(song.id) : download(credentials, song));
    } catch (err) {
      console.error(err);
      if (isDesktopTauriApp()) {
        showError(`Couldn't ${downloaded ? "remove the download of" : "download"} ${song.title}`, err);
      }
    }
  }

  if (songs.length === 0) {
    return <p className="px-1 py-6 text-sm text-text-subtle">No tracks.</p>;
  }

  return (
    <table className="w-full border-collapse text-left">
      <thead>
        <tr className="border-b border-border text-xs text-text-subtle">
          <th className="w-8 px-1 py-2 text-right font-normal md:w-10 md:px-3">#</th>
          {showAlbumCover && <th className="w-12 px-0 py-2 font-normal"></th>}
          <th className="px-2 py-2 font-normal">Title</th>
          {showAlbum && <th className="hidden px-2 py-2 font-normal md:table-cell md:w-1/4">Album</th>}
          <th className="w-10 px-2 py-2 font-normal"></th>
          <th className="hidden w-16 px-3 py-2 text-right font-normal md:table-cell">
            <Clock className="ml-auto h-4 w-4" />
          </th>
          <th className="w-10 px-2 py-2 font-normal"></th>
          {isTauriApp() && <th className="w-10 px-1 py-2 font-normal"></th>}
        </tr>
      </thead>
      <tbody>
        {songs.map((song, index) => {
          const isCurrent = currentTrack?.id === song.id && currentTrack !== undefined;
          const isStarred = starredSongIds.has(song.id);
          const menuOpen = openMenuIndex === index;
          const offline = offlineTracks[song.id];

          return (
            <tr
              key={song.id + index}
              onClick={() => handlePlay(index)}
              className={`group cursor-pointer border-b border-border/50 text-sm transition hover:bg-panel-hover ${
                isCurrent ? "text-spotify-green" : "text-text-primary"
              }`}
            >
              <td className="px-1 py-2.5 text-right text-text-subtle md:px-3" onClick={stopRowTap}>
                <button
                  type="button"
                  onClick={() => handlePlay(index)}
                  className="w-full text-right"
                  aria-label={`Play ${song.title}`}
                >
                  {isCurrent && isPlaying ? (
                    <AudioLines className="ml-auto h-3.5 w-3.5 text-spotify-green" />
                  ) : (
                    <>
                      <span className="group-hover:hidden">{index + 1}</span>
                      <Play className="ml-auto hidden h-3 w-3 group-hover:inline" fill="currentColor" />
                    </>
                  )}
                </button>
              </td>
              {showAlbumCover && (
                <td className="py-2.5 pl-0 pr-2">
                  <CoverImage
                    src={getCoverArtUrl(credentials, song.coverArt, 80)}
                    alt={song.title}
                    className="h-10 w-10"
                    rounded="sm"
                  />
                </td>
              )}
              <td className="min-w-0 px-2 py-2.5">
                <p className="line-clamp-1 font-medium">{song.title}</p>
                {offline?.status === "downloaded" && <p className="text-[10px] text-spotify-green">Downloaded · {DOWNLOAD_QUALITIES.find((option) => option.value === (offline.quality ?? "original"))?.label}</p>}
                {showArtist && (
                  <p className="line-clamp-1 text-xs text-text-subtle">{song.artist}</p>
                )}
              </td>
              {showAlbum && (
                <td className="hidden px-2 py-2.5 text-xs text-text-subtle md:table-cell">
                  <p className="line-clamp-1" title={song.album}>{song.album}</p>
                </td>
              )}
              <td className="px-2 py-2.5" onClick={stopRowTap}>
                <button
                  type="button"
                  onClick={() => toggleStarSong(credentials, song)}
                  className={`transition hover:scale-110 md:opacity-0 md:group-hover:opacity-100 ${
                    isStarred ? "!opacity-100 text-spotify-green" : "text-text-faint"
                  }`}
                  aria-label={isStarred ? "Unstar" : "Star"}
                >
                  <HeartIcon filled={isStarred} />
                </button>
              </td>
              <td className="hidden px-3 py-2.5 text-right text-text-subtle md:table-cell">
                {formatDuration(song.duration)}
              </td>
              <td className="relative px-2 py-2.5" onClick={stopRowTap}>
                <button
                  type="button"
                  onClick={(e) => {
                    if (!menuOpen) setMenuOpensUp(shouldOpenMenuUp(e.currentTarget));
                    setOpenMenuIndex(menuOpen ? null : index);
                    setSubmenuOpen(false);
                  }}
                  className="min-h-11 min-w-8 text-text-faint transition hover:text-text-primary md:opacity-0 md:group-hover:opacity-100"
                  aria-label="More options"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
                {menuOpen && (
                  <div
                    ref={menuRef}
                    className={`absolute right-2 z-30 w-52 rounded-md ${menuOpensUp ? "bottom-full mb-1" : "top-8"}  bg-panel-hover py-1 text-sm shadow-2xl`}
                  >
                    <MenuItem onClick={() => { addToQueue(song); setOpenMenuIndex(null); }}>
                      Add to queue
                    </MenuItem>
                    {isTauriApp() && (
                      <MenuItem onClick={() => toggleDownload(song)}>
                        {offline?.status === "downloaded" ? "Remove download" : "Download"}
                      </MenuItem>
                    )}
                    <div className="relative">
                      <MenuItem onClick={() => setSubmenuOpen((v) => !v)}>
                        Add to playlist ▸
                      </MenuItem>
                      {submenuOpen && (
                        <div className="py-1 pl-3 md:absolute md:left-full md:top-0 md:ml-1 md:w-52 md:rounded-md md:bg-panel-hover md:pl-0 md:shadow-2xl">
                          {playlists.length === 0 && (
                            <p className="px-3 py-2 text-xs text-text-faint">No playlists yet</p>
                          )}
                          {playlists.map((p) => (
                            <MenuItem key={p.id} onClick={() => handleAddToPlaylist(p.id, p.name, song)}>
                              {p.name}
                            </MenuItem>
                          ))}
                        </div>
                      )}
                    </div>
                    <MenuItem
                      onClick={() => {
                        toggleStarSong(credentials, song);
                        setOpenMenuIndex(null);
                      }}
                    >
                      {isStarred ? "Remove from Your Library" : "Save to Your Library"}
                    </MenuItem>
                    {extraMenuItems?.(song, index).map((item) => (
                      <MenuItem
                        key={item.label}
                        onClick={() => {
                          item.onClick();
                          setOpenMenuIndex(null);
                        }}
                      >
                        {item.label}
                      </MenuItem>
                    ))}
                  </div>
                )}
              </td>
              {isTauriApp() && (
                <td className="px-1 py-2.5 text-text-subtle" title={offline?.error} onClick={stopRowTap}>
                  {offline?.status === "downloading" ? (
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                  ) : offline?.status === "downloaded" ? (
                    <Check className="h-4 w-4 text-spotify-green" />
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleDownload(song)}
                      className="min-h-11 min-w-8"
                      aria-label={`Download ${song.title}`}
                    >
                      <Download className="h-4 w-4 transition md:opacity-0 md:group-hover:opacity-100" />
                    </button>
                  )}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Room the menu needs with the "Add to playlist" list expanded inline. */
const MENU_SPACE_PX = 260;

/**
 * Open the row menu upward when there isn't room below the button inside the
 * scrolling area; on mobile the player bar and bottom nav sit below it.
 */
function shouldOpenMenuUp(button: HTMLElement): boolean {
  const rect = button.getBoundingClientRect();
  const area = button.closest("main")?.getBoundingClientRect();
  const bottom = area ? area.bottom : window.innerHeight;
  const top = area ? area.top : 0;
  const below = bottom - rect.bottom;
  return below < MENU_SPACE_PX && rect.top - top > below;
}

/** Keeps taps on a row's action controls from also starting playback via the row's onClick. */
function stopRowTap(e: React.MouseEvent) {
  e.stopPropagation();
}

function MenuItem({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="block w-full px-3 py-2 text-left text-text-primary transition hover:bg-panel"
    >
      {children}
    </button>
  );
}
