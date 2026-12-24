import { beforeEach, describe, expect, it, vi } from "vitest";
import { setDesktopApp } from "../../test/helpers";

const keyring = vi.hoisted(() => ({ entries: new Map<string, string>() }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (cmd: string, args: Record<string, string>) => {
    if (cmd === "secret_get") return keyring.entries.get(args.account) ?? null;
    if (cmd === "secret_set") keyring.entries.set(args.account, args.password);
    if (cmd === "secret_delete") keyring.entries.delete(args.account);
    return null;
  }),
}));

const settings = {
  url: "http://192.168.4.100:8686",
  rootFolderPath: "/music",
  qualityProfileId: 1,
  metadataProfileId: 1,
};

async function loadStore() {
  vi.resetModules();
  const { useLidarrStore } = await import("../lidarrStore");
  await useLidarrStore.getState().load();
  return useLidarrStore;
}

beforeEach(() => {
  keyring.entries.clear();
  setDesktopApp(true);
});

describe("Lidarr settings", () => {
  it("keeps the API key in the keyring, never in localStorage", async () => {
    const L = await loadStore();
    await L.getState().save(settings, "SECRET-KEY");
    expect(keyring.entries.get("lidarr@http://192.168.4.100:8686")).toBe("SECRET-KEY");
    expect(localStorage.getItem("spotidrome.lidarr")).not.toContain("SECRET-KEY");
  });

  it("is restored on the next launch", async () => {
    const first = await loadStore();
    await first.getState().save(settings, "SECRET-KEY");
    const L = await loadStore();
    expect(L.getState().settings).toEqual(settings);
    expect(L.getState().connection()).toEqual({ url: settings.url, apiKey: "SECRET-KEY" });
  });

  it("disconnecting removes the key and settings", async () => {
    const L = await loadStore();
    await L.getState().save(settings, "SECRET-KEY");
    await L.getState().remove();
    expect(keyring.entries.size).toBe(0);
    expect(localStorage.getItem("spotidrome.lidarr")).toBeNull();
    expect(L.getState().connection()).toBeNull();
  });

  it("remembers artists added this session", async () => {
    const L = await loadStore();
    L.getState().markAdded("The Beatles");
    expect(L.getState().knownArtists?.has("beatles")).toBe(true);
  });
});
