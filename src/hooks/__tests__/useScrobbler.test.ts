import { beforeEach, describe, expect, it, vi } from "vitest";
import { songs, tick } from "../../test/helpers";

const fetchMock = vi.fn(async () => ({
  ok: true,
  json: async () => ({ "subsonic-response": { status: "ok" } }),
}));

/** Which scrobble calls were made: "false" = now playing, "true" = counted play. */
function scrobbles() {
  return fetchMock.mock.calls
    .map((call) => String((call as unknown[])[0]))
    .filter((url) => url.includes("/rest/scrobble.view"))
    .map((url) => new URL(url, "http://x").searchParams.get("submission"));
}

async function setup() {
  vi.stubGlobal("fetch", fetchMock);
  const { useAuthStore } = await import("../../store/authStore");
  useAuthStore.setState({
    status: "ready",
    isConfigured: true,
    credentials: { serverUrl: "https://music.example.com", username: "u", password: "p" },
  });
  const { usePlayerStore } = await import("../../store/playerStore");
  const { startScrobbler } = await import("../useScrobbler");
  startScrobbler();
  return usePlayerStore;
}

function playFor(P: Awaited<ReturnType<typeof setup>>, from: number, to: number) {
  for (let t = from; t <= to; t += 0.5) P.getState().setCurrentTime(t);
}

beforeEach(() => fetchMock.mockClear());

describe("scrobbling", () => {
  it("an early skip sends only 'now playing'", async () => {
    const P = await setup();
    P.getState().playQueue(songs(3), 0);
    playFor(P, 0, 5);
    await tick();
    expect(scrobbles()).toEqual(["false"]);
  });

  it("counts a play once half the song has been heard", async () => {
    const P = await setup();
    P.getState().playQueue(songs(3), 0);
    playFor(P, 0, 101);
    await tick();
    expect(scrobbles().filter((s) => s === "true")).toHaveLength(1);
  });

  it("seeking ahead doesn't count as listening", async () => {
    const P = await setup();
    P.getState().playQueue(songs(3), 0);
    P.getState().setCurrentTime(0.5);
    P.getState().setCurrentTime(150);
    playFor(P, 150, 160);
    await tick();
    expect(scrobbles()).not.toContain("true");
  });

  it("paused time doesn't count", async () => {
    const P = await setup();
    P.getState().playQueue(songs(3), 0);
    P.getState().pause();
    playFor(P, 0, 150);
    await tick();
    expect(scrobbles()).toEqual([]);
  });

  it("each repeat-one loop counts as a new play", async () => {
    const P = await setup();
    P.getState().playQueue(songs(1), 0);
    P.getState().cycleRepeat();
    P.getState().cycleRepeat();
    playFor(P, 0, 101);
    P.getState().next(true);
    playFor(P, 0, 101);
    await tick();
    expect(scrobbles().filter((s) => s === "true")).toHaveLength(2);
  });

  it("does nothing when scrobbling is turned off", async () => {
    const P = await setup();
    const { useSettingsStore } = await import("../../store/settingsStore");
    useSettingsStore.getState().setScrobbleEnabled(false);
    P.getState().playQueue(songs(1), 0);
    playFor(P, 0, 150);
    await tick();
    expect(scrobbles()).toEqual([]);
  });
});
