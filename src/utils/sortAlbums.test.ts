import { describe, it, expect } from "vitest";
import { sortAlbums } from "./sortAlbums";
import type { SubsonicAlbum } from "../types/subsonic";

describe("sortAlbums", () => {
  const createAlbum = (
    id: string,
    name: string,
    artist: string,
    year?: number
  ): SubsonicAlbum => ({
    id,
    name,
    artist,
    year,
    songCount: 10,
    duration: 3600,
    created: "2023-01-01T00:00:00Z",
  });

  const albums: SubsonicAlbum[] = [
    createAlbum("1", "Zebra", "Artist A", 2010),
    createAlbum("2", "Apple", "Artist C", 2020),
    createAlbum("3", "Banana", "Artist B", 2015),
    createAlbum("4", "No Year", "Artist A"),
    createAlbum("5", "Also No Year", "Artist B"),
    createAlbum("6", "Apple 2", "Artist C", 2020),
  ];

  it("sorts by artist ascending", () => {
    const sorted = sortAlbums(albums, "artist", "asc");
    expect(sorted.map((a) => a.id)).toEqual(["4", "1", "5", "3", "2", "6"]);
    // Artist A (No Year), Artist A (Zebra)
    // Artist B (Also No Year), Artist B (Banana)
    // Artist C (Apple), Artist C (Apple 2)
  });

  it("sorts by artist descending", () => {
    const sorted = sortAlbums(albums, "artist", "desc");
    expect(sorted.map((a) => a.id)).toEqual(["6", "2", "3", "5", "1", "4"]);
  });

  it("sorts by album name ascending", () => {
    const sorted = sortAlbums(albums, "album", "asc");
    expect(sorted.map((a) => a.id)).toEqual(["5", "2", "6", "3", "4", "1"]);
  });

  it("sorts by album name descending", () => {
    const sorted = sortAlbums(albums, "album", "desc");
    expect(sorted.map((a) => a.id)).toEqual(["1", "4", "3", "6", "2", "5"]);
  });

  it("sorts by year ascending and handles missing years", () => {
    const sorted = sortAlbums(albums, "year", "asc");
    expect(sorted.map((a) => a.id)).toEqual(["1", "3", "2", "6", "5", "4"]);
    // Missing years go last, and are sorted by album name among themselves
    // Also No Year (5), No Year (4)
    // Same year (2020) sorted by album name: Apple (2), Apple 2 (6)
  });

  it("sorts by year descending and handles missing years", () => {
    const sorted = sortAlbums(albums, "year", "desc");
    // Apple 2 (6) and Apple (2) are both 2020. Since direction is desc, fallback to album name is also descending!
    // So Apple 2 > Apple, so 6 comes before 2.
    // Missing years still go last, and their fallback sort is hardcoded to ascending (5 before 4).
    expect(sorted.map((a) => a.id)).toEqual(["6", "2", "3", "1", "5", "4"]);
  });

  it("falls back to album name when sorting keys are equal", () => {
    const sameArtistAlbums: SubsonicAlbum[] = [
      createAlbum("1", "Zebra", "Same Artist", 2020),
      createAlbum("2", "Apple", "Same Artist", 2020),
      createAlbum("3", "Banana", "Same Artist", 2020),
    ];

    // Sort by artist
    let sorted = sortAlbums(sameArtistAlbums, "artist", "asc");
    expect(sorted.map((a) => a.name)).toEqual(["Apple", "Banana", "Zebra"]);

    // Sort by year
    sorted = sortAlbums(sameArtistAlbums, "year", "asc");
    expect(sorted.map((a) => a.name)).toEqual(["Apple", "Banana", "Zebra"]);
  });

  it("handles missing artist/album safely", () => {
    // Override type safety to test edge cases where the API returns missing data
    const edgeCaseAlbums: any[] = [
      { id: "1", name: "Valid", artist: "Valid", year: 2020 },
      { id: "2", name: undefined, artist: "Valid", year: 2020 },
      { id: "3", name: "Valid", artist: undefined, year: 2020 },
    ];

    const sortedByArtist = sortAlbums(edgeCaseAlbums as SubsonicAlbum[], "artist", "asc");
    expect(sortedByArtist[0].id).toBe("3"); // undefined artist should come first (empty string)

    const sortedByAlbum = sortAlbums(edgeCaseAlbums as SubsonicAlbum[], "album", "asc");
    expect(sortedByAlbum[0].id).toBe("2"); // undefined album should come first (empty string)
  });
});
