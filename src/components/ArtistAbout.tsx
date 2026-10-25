import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import { useCredentials } from "../hooks/useCredentials";
import { getCoverArtUrl, subsonicApi } from "../api/subsonic";
import type { SubsonicArtistInfo2 } from "../types/subsonic";
import CoverImage from "./CoverImage";
import { openExternal } from "../utils/openExternal";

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
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setInfo(null);
    setExpanded(false);
    subsonicApi
      .getArtistInfo2(credentials, artistId)
      .then((result) => {
        if (!cancelled) setInfo(result);
      })
      .catch(() => {
        // Optional extra; the artist page works fine without it.
      });
    return () => {
      cancelled = true;
    };
  }, [credentials, artistId]);

  if (!info) return null;
  const bio = bioToText(info.biography);
  const similar = (info.similarArtist ?? []).filter((a) => a.id);
  if (!bio && similar.length === 0) return null;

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
    </div>
  );
}
