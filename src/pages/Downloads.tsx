import { Download } from "lucide-react";
import TrackList from "../components/TrackList";
import { useOfflineStore } from "../store/offlineStore";

export default function Downloads() {
  const tracks = useOfflineStore((state) => state.tracks);
  const songs = Object.values(tracks)
    .filter((track) => track.status === "downloaded" && track.song)
    .map((track) => track.song!);

  return (
    <div className="p-5 pb-10 sm:p-8">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-spotify-green text-black">
          <Download className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Downloads</h1>
          <p className="text-sm text-text-subtle">Available with no network connection</p>
        </div>
      </div>
      <TrackList songs={songs} showAlbum showAlbumCover />
    </div>
  );
}
