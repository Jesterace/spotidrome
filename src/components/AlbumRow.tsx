import AlbumCard from "./AlbumCard";
import type { SubsonicAlbum } from "../types/subsonic";

export default function AlbumRow({
  title,
  albums,
  loading,
}: {
  title: string;
  albums: SubsonicAlbum[];
  loading?: boolean;
}) {
  if (!loading && albums.length === 0) return null;

  return (
    <section className="mb-8">
      <h2 className="mb-3 px-6 text-xl font-bold text-text-primary sm:px-8">{title}</h2>
      <div className="flex gap-4 overflow-x-auto px-6 pb-2 sm:px-8">
        {loading
          ? Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="w-[170px] shrink-0 animate-pulse rounded-md bg-panel-raised p-3"
              >
                <div className="mb-3 aspect-square w-full rounded-md bg-panel-hover" />
                <div className="mb-1 h-3 w-3/4 rounded bg-panel-hover" />
                <div className="h-3 w-1/2 rounded bg-panel-hover" />
              </div>
            ))
          : albums.map((album) => <AlbumCard key={album.id} album={album} />)}
      </div>
    </section>
  );
}
