import { describe, expect, it } from "vitest";

const creds = { serverUrl: "https://music.example.com", username: "u", password: "p" };

describe("media URLs", () => {
  it("cover art URLs are stable across calls (no re-downloads on re-render)", async () => {
    const { getCoverArtUrl, getStreamUrl } = await import("../subsonic");
    expect(getCoverArtUrl(creds, "al-1", 80)).toBe(getCoverArtUrl(creds, "al-1", 80));
    expect(getStreamUrl(creds, "s1")).toBe(getStreamUrl(creds, "s1"));
  });

  it("a different login gets a different token", async () => {
    const { getCoverArtUrl } = await import("../subsonic");
    expect(getCoverArtUrl(creds, "al-1")).not.toBe(
      getCoverArtUrl({ ...creds, password: "other" }, "al-1"),
    );
  });

  it("direct URLs for native code are absolute", async () => {
    const { getDirectCoverArtUrl, getDirectStreamUrl } = await import("../subsonic");
    expect(getDirectCoverArtUrl(creds, "al-1")).toMatch(/^https:\/\/music\.example\.com\/rest\/getCoverArt\.view\?/);
    expect(getDirectStreamUrl(creds, "s1")).toMatch(/^https:\/\/music\.example\.com\/rest\/stream\.view\?/);
    expect(getDirectCoverArtUrl(creds, undefined)).toBeUndefined();
  });
});
