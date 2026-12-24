import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useCredentials } from "../hooks/useCredentials";
import { usePlaylistStore } from "../store/playlistStore";
import { getCoverArtUrl } from "../api/subsonic";
import CoverImage from "../components/CoverImage";

export default function Library() {
  const credentials = useCredentials();
  const navigate = useNavigate();
  const { playlists, loaded, loadPlaylists } = usePlaylistStore();

  useEffect(() => {
    if (!loaded) loadPlaylists(credentials).catch(() => {});
  }, [credentials, loaded, loadPlaylists]);

  return (
    <div className="px-6 pb-8 pt-6 sm:px-8">
      <h1 className="mb-6 text-2xl font-bold text-text-primary">Your Library</h1>

      <div className="mb-6 flex flex-wrap gap-3">
        {[["/albums", "Albums"], ["/artists", "Artists"], ["/favorites", "Favorites"], ["/downloads", "Downloads"]].map(([path, label]) => (
          <button key={path} type="button" onClick={() => navigate(path)} className="rounded-full bg-panel-raised px-4 py-3 text-sm text-text-primary">{label}</button>
        ))}
      </div>
      {playlists.length === 0 ? (
        <p className="text-text-subtle">
          No playlists yet. Create one from the sidebar to see it here.
        </p>
      ) : (
        <div className="flex flex-wrap gap-4">
          {playlists.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => navigate(`/playlist/${p.id}`)}
              className="w-[170px] rounded-md bg-panel-raised p-3 text-left transition hover:bg-panel-hover"
            >
              <CoverImage
                src={getCoverArtUrl(credentials, p.coverArt, 300)}
                alt={p.name}
                className="mb-3 aspect-square w-full"
                rounded="md"
              />
              <p className="line-clamp-1 text-sm font-semibold text-text-primary">{p.name}</p>
              <p className="line-clamp-1 mt-1 text-xs text-text-subtle">{p.songCount} songs</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
