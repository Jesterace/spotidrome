import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { subsonicApi, SubsonicApiError } from "./subsonic";
import * as platformFetch from "../utils/platformFetch";

// Mock the platformFetch utility
vi.mock("../utils/platformFetch", () => ({
  getPlatformFetch: vi.fn(),
  isTauriApp: vi.fn(() => false),
}));

// Mock js-md5 as subsonic.ts uses it for auth token generation
vi.mock("js-md5", () => ({
  md5: vi.fn(() => "mock-md5-token"),
}));

describe("subsonicApi", () => {
  const mockCreds = {
    serverUrl: "http://mockserver",
    username: "testuser",
    password: "testpassword",
  };

  let mockFetch: any;

  beforeEach(() => {
    // Reset global fetch and mocks
    vi.clearAllMocks();

    // Create a mock fetch implementation
    mockFetch = vi.fn();

    // Make getPlatformFetch return our mock fetch
    vi.mocked(platformFetch.getPlatformFetch).mockResolvedValue(mockFetch);

    // Mock global crypto used in randomSalt
    Object.defineProperty(globalThis, "crypto", {
      value: {
        getRandomValues: (arr: Uint8Array) => {
          for (let i = 0; i < arr.length; i++) {
            arr[i] = i;
          }
          return arr;
        }
      },
      writable: true,
    });
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe("Error handling in request()", () => {
    it("throws SubsonicApiError when network fetch fails", async () => {
      mockFetch.mockRejectedValueOnce(new Error("Network Error"));

      await expect(subsonicApi.ping(mockCreds)).rejects.toThrowError(
        new SubsonicApiError(
          "Could not reach the Navidrome server. Check the server URL and your network connection."
        )
      );
    });

    it("throws SubsonicApiError on non-ok HTTP status", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
      });

      await expect(subsonicApi.ping(mockCreds)).rejects.toThrowError(
        new SubsonicApiError("Server returned HTTP 404")
      );
    });

    it("throws SubsonicApiError on malformed JSON response", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        // Mock res.json() failing
        json: vi.fn().mockRejectedValueOnce(new SyntaxError("Unexpected token < in JSON at position 0")),
      });

      await expect(subsonicApi.ping(mockCreds)).rejects.toThrowError(
        new SubsonicApiError("Server returned an invalid response.")
      );
    });

    it("throws SubsonicApiError when Subsonic API status is failed", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValueOnce({
          "subsonic-response": {
            status: "failed",
            error: {
              code: 40,
              message: "Wrong username or password.",
            },
          },
        }),
      });

      await expect(subsonicApi.ping(mockCreds)).rejects.toMatchObject({
        name: "SubsonicApiError",
        message: "Wrong username or password.",
        code: 40,
      });
    });

    it("throws SubsonicApiError for unknown Subsonic error if error object is missing", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValueOnce({
          "subsonic-response": {
            status: "failed",
            // missing error object
          },
        }),
      });

      await expect(subsonicApi.ping(mockCreds)).rejects.toThrowError(
        new SubsonicApiError("Unknown Subsonic API error")
      );
    });
  });

  describe("Successful requests", () => {
    it("handles a successful ping", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValueOnce({
          "subsonic-response": {
            status: "ok",
            version: "1.16.1",
          },
        }),
      });

      await expect(subsonicApi.ping(mockCreds)).resolves.toBeUndefined();

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const calledUrl = new URL(mockFetch.mock.calls[0][0], "http://localhost");
      expect(calledUrl.pathname).toBe("/rest/ping.view");
      expect(calledUrl.searchParams.get("u")).toBe("testuser");
    });
  });
});
