import { useNavigate } from "react-router-dom";
import { useCredentials } from "../hooks/useCredentials";
import { getCoverArtUrl, subsonicApi } from "../api/subsonic";
import { usePlayerStore } from "../store/playerStore";
import CoverImage from "./CoverImage";
import { PlayIcon } from "./icons";
import type { SubsonicAlbum } from "../types/subsonic";
import { showError } from "../store/toastStore";

export default function AlbumCard({
  album,
  subtitle = "artist",
}: {
  album: SubsonicAlbum;
  subtitle?: "artist" | "year";
}) {
  const credentials = useCredentials();
  const navigate = useNavigate();
  const playQueue = usePlayerStore((s) => s.playQueue);

  async function handlePlay(e: React.MouseEvent) {
    e.stopPropagation();
    try {
      const full = await subsonicApi.getAlbum(credentials, album.id);
      if (full.song?.length) playQueue(full.song, 0);
    } catch (err) {
      showError(`Couldn't play ${album.name}`, err);
    }
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => navigate(`/album/${album.id}`)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          navigate(`/album/${album.id}`);
        }
      }}
      className="group w-[170px] shrink-0 cursor-pointer rounded-md bg-panel-raised p-3 text-left transition hover:bg-panel-hover"
    >
      <div className="relative mb-3">
        <CoverImage
          src={getCoverArtUrl(credentials, album.coverArt, 300)}
          alt={album.name}
          className="aspect-square w-full shadow-lg"
          rounded="md"
        />
        <button
          type="button"
          onClick={handlePlay}
          className="absolute bottom-2 right-2 flex h-11 w-11 translate-y-2 items-center justify-center rounded-full bg-spotify-green text-black opacity-0 shadow-xl transition-all duration-200 hover:scale-105 group-hover:translate-y-0 group-hover:opacity-100"
          aria-label={`Play ${album.name}`}
        >
          <PlayIcon className="h-5 w-5" />
        </button>
      </div>
      <p className="line-clamp-1 text-sm font-semibold text-text-primary">{album.name}</p>
      <p className="line-clamp-1 mt-1 text-xs text-text-subtle">
        {subtitle === "year" ? album.year ?? "Year unknown" : album.artist}
      </p>
    </div>
  );
}
