import { useEffect, useState } from "react";
import { useCredentials } from "../hooks/useCredentials";
import { subsonicApi } from "../api/subsonic";
import type { SubsonicAlbum } from "../types/subsonic";
import AlbumRow from "../components/AlbumRow";

interface Rows {
  newest: SubsonicAlbum[];
  frequent: SubsonicAlbum[];
  recent: SubsonicAlbum[];
  random: SubsonicAlbum[];
}

const ROW_DEFS: { key: keyof Rows; title: string; type: Parameters<typeof subsonicApi.getAlbumList2>[1] }[] = [
  { key: "recent", title: "Recently Played", type: "recent" },
  { key: "newest", title: "Recently Added", type: "newest" },
  { key: "frequent", title: "Most Played", type: "frequent" },
  { key: "random", title: "Random Picks", type: "random" },
];

export default function Home() {
  const credentials = useCredentials();
  const [rows, setRows] = useState<Rows>({ newest: [], frequent: [], recent: [], random: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all(
      ROW_DEFS.map((def) => subsonicApi.getAlbumList2(credentials, def.type, 20, 0)),
    )
      .then((results) => {
        if (cancelled) return;
        const next: Rows = { newest: [], frequent: [], recent: [], random: [] };
        ROW_DEFS.forEach((def, i) => {
          next[def.key] = results[i];
        });
        setRows(next);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load albums");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [credentials]);

  const hasAny = Object.values(rows).some((r) => r.length > 0);

  return (
    <div className="pb-8 pt-6">
      <h1 className="mb-6 px-6 text-2xl font-bold text-text-primary sm:px-8">Good to see you</h1>

      {error && (
        <p className="mx-6 mb-6 rounded-md bg-red-500/10 px-4 py-3 text-sm text-red-400 sm:mx-8">
          {error}
        </p>
      )}

      {!loading && !error && !hasAny && (
        <p className="px-6 text-text-subtle sm:px-8">
          No albums found yet. Add some music to your Navidrome library to get started.
        </p>
      )}

      {ROW_DEFS.map((def) => (
        <AlbumRow key={def.key} title={def.title} albums={rows[def.key]} loading={loading} />
      ))}
    </div>
  );
}
