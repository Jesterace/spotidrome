import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import { useCredentials } from "../hooks/useCredentials";
import { getCoverArtUrl, subsonicApi } from "../api/subsonic";
import type { SubsonicArtistInfo2 } from "../types/subsonic";
import CoverImage from "./CoverImage";
import { openExternal } from "../utils/openExternal";
import { isDesktopTauriApp } from "../utils/platformFetch";
import { useLidarrStore } from "../store/lidarrStore";
import AddToLidarrButton from "./AddToLidarrButton";

/**
 * Last.fm biographies arrive as HTML with a trailing "Read more on Last.fm"
 * link. Parse it inertly (DOMParser never runs scripts) and keep plain text;
 * the Last.fm link gets its own button.
 */
function bioToText(html: string | undefined): string {
  if (!html) return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("a").forEach((a) => {
    if (/read more on last\.fm/i.test(a.textContent ?? "")) a.remove();
  });
  return (doc.body.textContent ?? "").replace(/\s+\n/g, "\n").trim();
}

export default function ArtistAbout({ artistId }: { artistId: string }) {
  const credentials = useCredentials();
  const navigate = useNavigate();
  const [info, setInfo] = useState<SubsonicArtistInfo2 | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [expanded, setExpanded] = useState(false);
  const desktop = isDesktopTauriApp();
  const lidarrConnected = useLidarrStore((s) => s.connection() !== null);
  const loadLidarr = useLidarrStore((s) => s.load);
  const knownArtists = useLidarrStore((s) => s.knownArtists);
  const refreshKnownArtists = useLidarrStore((s) => s.refreshKnownArtists);

  useEffect(() => {
    let cancelled = false;
    setInfo(null);
    setMissing([]);
    setExpanded(false);
    // Similar artists in the library, then the full list (incl. ones you
    // don't have); "missing" is whatever is only in the second one.
    Promise.all([
      subsonicApi.getArtistInfo2(credentials, artistId),
      desktop ? subsonicApi.getArtistInfo2(credentials, artistId, true) : Promise.resolve(null),
    ])
      .then(([inLibrary, all]) => {
        if (cancelled) return;
        setInfo(inLibrary);
        if (all) {
          const have = new Set((inLibrary.similarArtist ?? []).map((a) => a.name.toLowerCase()));
          const haveIds = new Set((inLibrary.similarArtist ?? []).map((a) => a.id));
          setMissing(
            (all.similarArtist ?? [])
              .filter((a) => !have.has(a.name.toLowerCase()) && !(a.id && haveIds.has(a.id)))
              .map((a) => a.name)
              .slice(0, 12),
          );
        }
      })
      .catch(() => {
        // Optional extra; the artist page works fine without it.
      });
    return () => {
      cancelled = true;
    };
  }, [credentials, artistId, desktop]);

  useEffect(() => {
    if (desktop) loadLidarr();
  }, [desktop, loadLidarr]);

  // Learn which artists Lidarr already has (once per session).
  useEffect(() => {
    if (lidarrConnected && missing.length > 0 && knownArtists === null) {
      refreshKnownArtists().catch(() => {});
    }
  }, [lidarrConnected, missing.length, knownArtists, refreshKnownArtists]);

  if (!info) return null;
  const bio = bioToText(info.biography);
  const similar = (info.similarArtist ?? []).filter((a) => a.id);
  if (!bio && similar.length === 0 && missing.length === 0) return null;

  return (
    <div className="flex flex-col gap-8 px-6 pt-8 sm:px-8">
      {bio && (
        <section className="max-w-3xl">
          <h2 className="mb-3 text-xl font-bold text-text-primary">About</h2>
          <p
            className={`whitespace-pre-line text-sm leading-relaxed text-text-subtle ${
              expanded ? "" : "line-clamp-4"
            }`}
          >
            {bio}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-4 text-sm">
            {bio.length > 300 && (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="font-semibold text-text-primary hover:underline"
              >
                {expanded ? "Show less" : "Show more"}
              </button>
            )}
            {info.lastFmUrl && (
              <button
                type="button"
                onClick={() => openExternal(info.lastFmUrl!)}
                className="flex items-center gap-1 text-text-subtle hover:text-text-primary hover:underline"
                title="Opens in your web browser"
              >
                Read more on Last.fm
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </section>
      )}

      {similar.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-bold text-text-primary">Similar artists in your library</h2>
          <div className="flex gap-4 overflow-x-auto pb-2">
            {similar.map((artist) => (
              <button
                key={artist.id}
                type="button"
                onClick={() => navigate(`/artist/${artist.id}`)}
                className="flex w-[140px] shrink-0 flex-col items-center gap-2 rounded-md p-3 text-center transition hover:bg-panel-hover"
              >
                <CoverImage
                  src={getCoverArtUrl(credentials, artist.coverArt, 200)}
                  alt={artist.name}
                  className="h-28 w-28"
                  rounded="full"
                />
                <p className="line-clamp-1 text-sm font-medium text-text-primary">{artist.name}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {missing.length > 0 && (
        <section>
          <h2 className="mb-1 text-xl font-bold text-text-primary">Similar artists you don't have</h2>
          <p className="mb-3 text-xs text-text-faint">
            From Last.fm. Adding to Lidarr follows new releases only; nothing downloads until you
            pick albums in Lidarr.
          </p>
          <div className="flex gap-4 overflow-x-auto pb-2">
            {missing.map((name) => (
              <div
                key={name}
                className="flex w-[150px] shrink-0 flex-col items-center gap-2 rounded-md p-3 text-center"
              >
                <div className="flex h-28 w-28 items-center justify-center rounded-full bg-panel-hover text-3xl font-bold text-text-faint">
                  {name.trim().charAt(0).toUpperCase()}
                </div>
                <p className="line-clamp-1 text-sm font-medium text-text-primary" title={name}>
                  {name}
                </p>
                <AddToLidarrButton name={name} />
                <button
                  type="button"
                  onClick={() =>
                    openExternal(`https://www.last.fm/music/${encodeURIComponent(name.replace(/ /g, "+"))}`)
                  }
                  className="flex items-center gap-1 text-xs text-text-subtle hover:text-text-primary hover:underline"
                  title="Preview on Last.fm (opens in your browser)"
                >
                  Last.fm <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
