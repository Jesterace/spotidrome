import { beforeEach, describe, expect, it, vi } from "vitest";
import { setDesktopApp, songs } from "../../test/helpers";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

const creds = { serverUrl: "https://music.example.com", username: "u", password: "p" };
const load = async () => (await import("../offlineStore")).useOfflineStore;

beforeEach(() => {
  setDesktopApp(true);
  invoke.mockReset();
  invoke.mockImplementation(async (cmd, args) =>
    cmd === "offline_file_size" ? 5 : `/offline/${args.trackId}.${args.extension}`,
  );
});

describe("downloads", () => {
  it("saves a song once and remembers it after a restart", async () => {
    let O = await load();
    const song = { ...songs(1)[0], suffix: "flac" };
    await O.getState().download(creds, song);
    await O.getState().download(creds, song);
    expect(invoke.mock.calls.filter(([cmd]) => cmd === "offline_download")).toHaveLength(1);
    expect(invoke.mock.calls[0][1].url).toMatch(
      /^https:\/\/music\.example\.com\/rest\/download\.view\?.*id=s1/,
    );
    expect(await O.getState().localPath("s1")).toBe("/offline/s1.flac");
    expect(localStorage.getItem("spotidrome.offline")).not.toContain("t=");
    vi.resetModules();
    O = await load();
    expect(await O.getState().localPath("s1")).toBe("/offline/s1.flac");
  });

  it("keeps going past a failure, which can be retried", async () => {
    const O = await load();
    invoke.mockRejectedValueOnce("HTTP 500");
    expect(await O.getState().downloadAll(creds, songs(3))).toBe(1);
    expect(O.getState().tracks.s1).toMatchObject({ status: "failed", error: "HTTP 500" });
    expect(await O.getState().localPath("s1")).toBeUndefined();
    expect(await O.getState().localPath("s3")).toBeDefined();
    await O.getState().download(creds, songs(1)[0]);
    expect(await O.getState().localPath("s1")).toBeDefined();
  });

  it("removes the file and forgets it", async () => {
    const O = await load();
    await O.getState().download(creds, songs(1)[0]);
    const path = await O.getState().localPath("s1");
    await O.getState().remove("s1");
    expect(invoke).toHaveBeenLastCalledWith("offline_remove", { path });
    expect(O.getState().tracks.s1).toBeUndefined();
  });
});
