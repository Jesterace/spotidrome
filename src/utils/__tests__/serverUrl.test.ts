import { describe, expect, it } from "vitest";
import { normalizeServerUrl } from "../serverUrl";

describe("normalizeServerUrl", () => {
  it.each([
    ["music.gaiabox.org", "https://music.gaiabox.org"],
    ["music.gaiabox.org/", "https://music.gaiabox.org"],
    ["http://music.gaiabox.org", "http://music.gaiabox.org"],
    ["https://music.gaiabox.org", "https://music.gaiabox.org"],
    ["192.168.4.100:4533", "http://192.168.4.100:4533"],
    ["localhost:4533", "http://localhost:4533"],
    ["gaia:4533", "http://gaia:4533"],
    ["gaia.local:4533", "http://gaia.local:4533"],
    ["gaia.lan", "http://gaia.lan"],
    ["  Music.Example.com:8443/navidrome/ ", "https://Music.Example.com:8443/navidrome"],
  ])("%s -> %s", (input, expected) => {
    expect(normalizeServerUrl(input)).toBe(expected);
  });
});
