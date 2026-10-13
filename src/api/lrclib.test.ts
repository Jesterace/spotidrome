import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fetchLrcLibLyrics } from "./lrclib";

describe("fetchLrcLibLyrics", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should return the exact match if getExact succeeds", async () => {
    const mockExactResult = {
      id: 1,
      trackName: "Test Track",
      artistName: "Test Artist",
      albumName: "Test Album",
      duration: 180,
      instrumental: false,
      plainLyrics: "test lyrics",
      syncedLyrics: null,
    };

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => mockExactResult,
    } as Response);

    const result = await fetchLrcLibLyrics({
      trackName: "Test Track",
      artistName: "Test Artist",
      durationSeconds: 180,
    });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetch).mock.calls[0][0]).toContain("/get?");
    expect(result).toEqual(mockExactResult);
  });

  it("should use fuzzy search fallback and find a close match by duration", async () => {
    const mockSearchResult = [
      {
        id: 2,
        trackName: "Test Track",
        artistName: "Test Artist",
        albumName: "Wrong Album",
        duration: 150, // not close
        instrumental: false,
        plainLyrics: "wrong lyrics",
        syncedLyrics: null,
      },
      {
        id: 3,
        trackName: "Test Track",
        artistName: "Test Artist",
        albumName: "Correct Album",
        duration: 181, // close match (within 2 seconds of 180)
        instrumental: false,
        plainLyrics: "correct lyrics",
        syncedLyrics: null,
      },
    ];

    vi.mocked(fetch)
      .mockResolvedValueOnce({
        ok: false, // getExact fails with 404
      } as Response)
      .mockResolvedValueOnce({
        ok: true, // search succeeds
        json: async () => mockSearchResult,
      } as Response);

    const result = await fetchLrcLibLyrics({
      trackName: "Test Track",
      artistName: "Test Artist",
      durationSeconds: 180,
    });

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(vi.mocked(fetch).mock.calls[0][0]).toContain("/get?");
    expect(vi.mocked(fetch).mock.calls[1][0]).toContain("/search?");
    expect(result).toEqual(mockSearchResult[1]); // should be the close match
  });

  it("should return the first search result if no close match is found", async () => {
    const mockSearchResult = [
      {
        id: 2,
        trackName: "Test Track",
        artistName: "Test Artist",
        albumName: "Wrong Album",
        duration: 150, // not close
        instrumental: false,
        plainLyrics: "wrong lyrics",
        syncedLyrics: null,
      },
    ];

    vi.mocked(fetch)
      .mockResolvedValueOnce({
        ok: false, // getExact fails with 404
      } as Response)
      .mockResolvedValueOnce({
        ok: true, // search succeeds
        json: async () => mockSearchResult,
      } as Response);

    const result = await fetchLrcLibLyrics({
      trackName: "Test Track",
      artistName: "Test Artist",
      durationSeconds: 180,
    });

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(result).toEqual(mockSearchResult[0]);
  });

  it("should return null if both exact and search fail", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce({
        ok: false,
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [],
      } as Response);

    const result = await fetchLrcLibLyrics({
      trackName: "Test Track",
      artistName: "Test Artist",
      durationSeconds: 180,
    });

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(result).toBeNull();
  });
});
