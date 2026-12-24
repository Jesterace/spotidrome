import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildAddArtistBody,
  lidarrApi,
  lidarrSearchPageUrl,
  normalizeArtistName,
  pickExactMatch,
  type LidarrArtist,
} from "../lidarr";

const conn = { url: "http://192.168.4.100:8686/", apiKey: "KEY123" };
const defaults = { rootFolderPath: "/music", qualityProfileId: 2, metadataProfileId: 3 };
const lookupResult: LidarrArtist = {
  artistName: "Boards of Canada",
  foreignArtistId: "69158f97-4c07-4c4e-baf8-4e4ab1ed666e",
  overview: "Scottish duo",
};

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

function respond(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce({ ok: status < 400, status, json: async () => body });
}

describe("matching artist names", () => {
  it.each([
    ["The Beatles", "beatles"],
    ["Beyoncé", "beyonce"],
    ["Simon & Garfunkel", "simon and garfunkel"],
    ["  AC/DC ", "ac dc"],
  ])("normalises %s", (input, expected) => {
    expect(normalizeArtistName(input)).toBe(expected);
  });

  it("only accepts an exact (normalised) match", () => {
    const results = [
      { artistName: "Boards of Canada Tribute", foreignArtistId: "x" },
      { artistName: "Boards Of Canada", foreignArtistId: "y" },
    ];
    expect(pickExactMatch(results, "Boards of Canada")?.foreignArtistId).toBe("y");
    expect(pickExactMatch(results, "Boards")).toBeUndefined();
  });
});

describe("adding an artist", () => {
  it("follows new releases only and downloads nothing", () => {
    const body = buildAddArtistBody(lookupResult, defaults);
    expect(body).toMatchObject({
      foreignArtistId: lookupResult.foreignArtistId,
      rootFolderPath: "/music",
      qualityProfileId: 2,
      metadataProfileId: 3,
      monitored: true,
      monitorNewItems: "new",
      addOptions: { monitor: "future", searchForMissingAlbums: false },
    });
  });

  it("POSTs to /api/v1/artist with the API key header", async () => {
    respond(201, { ...lookupResult, id: 7 });
    await lidarrApi.addArtist(conn, lookupResult, defaults);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://192.168.4.100:8686/api/v1/artist");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["X-Api-Key"]).toBe("KEY123");
    expect(JSON.parse(String(init.body)).addOptions.searchForMissingAlbums).toBe(false);
  });

  it("encodes the lookup term", async () => {
    respond(200, []);
    await lidarrApi.lookup(conn, "Simon & Garfunkel");
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "http://192.168.4.100:8686/api/v1/artist/lookup?term=Simon%20%26%20Garfunkel",
    );
  });
});

describe("errors", () => {
  it("explains a wrong API key", async () => {
    respond(401, {});
    await expect(lidarrApi.status(conn)).rejects.toThrow("Lidarr rejected the API key.");
  });

  it("passes on Lidarr's own error message", async () => {
    respond(400, [{ errorMessage: "This artist has already been added" }]);
    await expect(lidarrApi.addArtist(conn, lookupResult, defaults)).rejects.toThrow(
      "Lidarr returned HTTP 400: This artist has already been added",
    );
  });

  it("explains when Lidarr can't be reached", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("network down"));
    await expect(lidarrApi.status(conn)).rejects.toThrow(/Couldn't reach Lidarr \(network down\)/);
  });
});

it("links to Lidarr's own search page", () => {
  expect(lidarrSearchPageUrl("http://lidarr:8686/", "Sigur Rós")).toBe(
    "http://lidarr:8686/add/search?term=Sigur%20R%C3%B3s",
  );
});
