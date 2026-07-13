import type { AlbumSortKey, SortDirection } from "../utils/sortAlbums";

const LABELS: Record<AlbumSortKey, string> = {
  artist: "Artist",
  album: "Album",
  year: "Year",
};

export default function AlbumSortControl({
  sortKey,
  direction,
  onChangeKey,
  onToggleDirection,
}: {
  sortKey: AlbumSortKey;
  direction: SortDirection;
  onChangeKey: (key: AlbumSortKey) => void;
  onToggleDirection: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <select
        value={sortKey}
        onChange={(e) => onChangeKey(e.target.value as AlbumSortKey)}
        className="rounded-full bg-panel-raised px-3 py-1.5 text-xs font-semibold text-text-primary outline-none hover:bg-panel-hover"
        aria-label="Sort by"
      >
        {(Object.keys(LABELS) as AlbumSortKey[]).map((key) => (
          <option key={key} value={key}>
            Sort by {LABELS[key]}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={onToggleDirection}
        title={direction === "asc" ? "Ascending" : "Descending"}
        aria-label={`Sort direction: ${direction === "asc" ? "ascending" : "descending"}`}
        className="flex h-7 w-7 items-center justify-center rounded-full text-text-subtle transition hover:bg-panel-hover hover:text-text-primary"
      >
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className={`h-4 w-4 transition-transform ${direction === "desc" ? "rotate-180" : ""}`}
        >
          <path d="M12 5l6 6h-4v8h-4v-8H6l6-6z" />
        </svg>
      </button>
    </div>
  );
}
