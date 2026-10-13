import type { SubsonicAlbum } from "../types/subsonic";

export type AlbumSortKey = "artist" | "album" | "year";
export type SortDirection = "asc" | "desc";

export function sortAlbums(
  albums: SubsonicAlbum[],
  key: AlbumSortKey,
  direction: SortDirection,
): SubsonicAlbum[] {
  const sorted = [...albums].sort((a, b) => {
    // Missing dates are not meaningful as zero and should not jump to the
    // front when sorting oldest-first (or newest-first after inversion).
    if (key === "year" && (a.year === undefined || b.year === undefined)) {
      if (a.year === undefined && b.year === undefined) {
        return (a.name ?? "").localeCompare(b.name ?? "");
      }
      return a.year === undefined ? 1 : -1;
    }

    let cmp = 0;
    switch (key) {
      case "artist":
        cmp = (a.artist ?? "").localeCompare(b.artist ?? "");
        break;
      case "album":
        cmp = (a.name ?? "").localeCompare(b.name ?? "");
        break;
      case "year":
        cmp = a.year! - b.year!;
        break;
    }
    if (cmp === 0) cmp = (a.name ?? "").localeCompare(b.name ?? "");
    return direction === "asc" ? cmp : -cmp;
  });
  return sorted;
}
