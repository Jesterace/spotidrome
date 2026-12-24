import { useEffect, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { Home, Search, Library, Users, Disc3, Plus, Settings, ChevronRight, Download } from "lucide-react";
import { useCredentials } from "../hooks/useCredentials";
import { usePlaylistStore } from "../store/playlistStore";
import { HeartIcon } from "./icons";
import { isTauriApp } from "../utils/platformFetch";

const PLAYLISTS_OPEN_KEY = "spotidrome.sidebar.playlistsOpen";

function loadPlaylistsOpen(): boolean {
  try {
    return localStorage.getItem(PLAYLISTS_OPEN_KEY) !== "false";
  } catch {
    return true;
  }
}

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-4 rounded-md px-3 py-2 text-sm font-semibold transition ${
    isActive ? "text-text-primary" : "text-text-subtle hover:text-text-primary"
  }`;

export default function Sidebar() {
  const credentials = useCredentials();
  const navigate = useNavigate();
  const { playlists, loaded, loadPlaylists, createPlaylist } = usePlaylistStore();
  const [creating, setCreating] = useState(false);
  const [playlistsOpen, setPlaylistsOpen] = useState(loadPlaylistsOpen);

  function togglePlaylists() {
    const next = !playlistsOpen;
    setPlaylistsOpen(next);
    try {
      localStorage.setItem(PLAYLISTS_OPEN_KEY, String(next));
    } catch {
      // Not fatal: it just won't be remembered.
    }
  }

  useEffect(() => {
    if (!loaded) loadPlaylists(credentials).catch(() => {});
  }, [credentials, loaded, loadPlaylists]);

  async function handleCreatePlaylist() {
    if (creating) return;
    setCreating(true);
    try {
      const name = `My Playlist #${playlists.length + 1}`;
      const playlist = await createPlaylist(credentials, name);
      navigate(`/playlist/${playlist.id}`);
    } finally {
      setCreating(false);
    }
  }

  return (
    <aside className="flex h-full w-60 shrink-0 flex-col gap-2 bg-app-bg p-2 max-md:w-16">
      <div className="flex flex-col gap-1 rounded-lg bg-panel p-2">
        <div className="mb-2 flex items-center gap-2 px-2 pt-1">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-spotify-green text-sm font-bold text-black">
            S
          </div>
          <span className="text-lg font-bold text-text-primary max-md:hidden">SpotiDrome</span>
        </div>
        <NavLink to="/" end className={navLinkClass}>
          <Home className="h-6 w-6 shrink-0" />
          <span className="max-md:hidden">Home</span>
        </NavLink>
        <NavLink to="/favorites" className={navLinkClass}>
          <HeartIcon filled className="h-6 w-6 shrink-0" />
          <span className="max-md:hidden">Favorites</span>
        </NavLink>
        <NavLink to="/search" className={navLinkClass}>
          <Search className="h-6 w-6 shrink-0" />
          <span className="max-md:hidden">Search</span>
        </NavLink>
        <NavLink to="/artists" className={navLinkClass}>
          <Users className="h-6 w-6 shrink-0" />
          <span className="max-md:hidden">Artists</span>
        </NavLink>
        <NavLink to="/albums" className={navLinkClass}>
          <Disc3 className="h-6 w-6 shrink-0" />
          <span className="max-md:hidden">Albums</span>
        </NavLink>
        <NavLink to="/library" className={navLinkClass}>
          <Library className="h-6 w-6 shrink-0" />
          <span className="max-md:hidden">Your Library</span>
        </NavLink>
        {isTauriApp() && (
          <NavLink to="/downloads" className={navLinkClass}>
            <Download className="h-6 w-6 shrink-0" />
            <span className="max-md:hidden">Downloads</span>
          </NavLink>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1 overflow-hidden rounded-lg bg-panel p-2">
        <div className="flex items-center justify-between px-2 pb-1 pt-1">
          <button
            type="button"
            onClick={togglePlaylists}
            aria-expanded={playlistsOpen}
            title={playlistsOpen ? "Hide playlists" : "Show playlists"}
            className="flex items-center gap-1 rounded-md text-sm font-semibold text-text-subtle transition hover:text-text-primary max-md:hidden"
          >
            <ChevronRight
              className={`h-4 w-4 shrink-0 transition-transform ${playlistsOpen ? "rotate-90" : ""}`}
            />
            Playlists
            {!playlistsOpen && playlists.length > 0 && (
              <span className="font-normal text-text-faint">({playlists.length})</span>
            )}
          </button>
          <button
            type="button"
            onClick={handleCreatePlaylist}
            disabled={creating}
            title="Create playlist"
            className="flex h-7 w-7 items-center justify-center rounded-full text-text-subtle transition hover:bg-panel-hover hover:text-text-primary"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
        <div className={`flex-1 overflow-y-auto ${playlistsOpen ? "" : "md:invisible"}`}>
          {playlists.length === 0 && (
            <p className="px-2 py-2 text-xs text-text-faint max-md:hidden">
              No playlists yet.
            </p>
          )}
          {playlists.map((p) => (
            <NavLink
              key={p.id}
              to={`/playlist/${p.id}`}
              className={({ isActive }) =>
                `block truncate rounded-md px-2 py-2 text-sm transition ${
                  isActive
                    ? "bg-panel-hover text-text-primary"
                    : "text-text-subtle hover:text-text-primary"
                }`
              }
            >
              <span className="max-md:hidden">{p.name}</span>
              <span className="hidden max-md:inline">🎵</span>
            </NavLink>
          ))}
        </div>
        <NavLink to="/settings" className={navLinkClass}>
          <Settings className="h-5 w-5 shrink-0" />
          <span className="max-md:hidden">Settings</span>
        </NavLink>
      </div>
    </aside>
  );
}
