import { beforeEach, describe, expect, it, vi } from "vitest";
import { setDesktopApp, songs, tick } from "../../test/helpers";

const bridge = vi.hoisted(() => ({
  calls: [] as [string, Record<string, unknown> | undefined][],
  handlers: new Map<string, (event: { payload: unknown }) => void>(),
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (cmd: string, args?: Record<string, unknown>) => {
    bridge.calls.push([cmd, args]);
  }),
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (name: string, fn: (event: { payload: unknown }) => void) => {
    bridge.handlers.set(name, fn);
    return () => bridge.handlers.delete(name);
  }),
}));

let focused = true;

function take() {
  const out = bridge.calls.splice(0);
  return out;
}
const trackCall = (calls: ReturnType<typeof take>) => calls.find(([cmd]) => cmd === "media_set_track")?.[1];
const mediaKey = (payload: Record<string, unknown>) => bridge.handlers.get("media://control")!({ payload });

async function setup() {
  vi.stubGlobal("document", { hasFocus: () => focused });
  const { useAuthStore } = await import("../../store/authStore");
  useAuthStore.setState({
    status: "ready",
    isConfigured: true,
    credentials: { serverUrl: "https://music.example.com", username: "u", password: "p" },
  });
  const { usePlayerStore } = await import("../../store/playerStore");
  const { useSettingsStore } = await import("../../store/settingsStore");
  const { startMediaControls } = await import("../useMediaControls");
  startMediaControls();
  await tick();
  take();
  return { P: usePlayerStore, S: useSettingsStore };
}

beforeEach(() => {
  setDesktopApp(true);
  focused = true;
  bridge.calls.length = 0;
  bridge.handlers.clear();
});

describe("desktop now-playing info", () => {
  it("sends track info with an absolute cover URL", async () => {
    const { P } = await setup();
    P.getState().playQueue(songs(3), 0);
    await tick();
    const track = trackCall(take()) as { track: { title: string; coverUrl: string } };
    expect(track.track.title).toBe("S1");
    expect(track.track.coverUrl).toMatch(/^https:\/\/music\.example\.com\/rest\/getCoverArt\.view/);
  });

  it("doesn't flood the desktop during normal playback, but reports seeks", async () => {
    const { P } = await setup();
    P.getState().playQueue(songs(3), 0);
    await tick();
    take();
    for (let t = 0; t <= 10; t += 0.25) P.getState().setCurrentTime(t);
    await tick();
    expect(take()).toHaveLength(0);
    P.getState().requestSeek(120);
    await tick();
    const calls = take();
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toMatchObject({ position: 120 });
  });

  it("clears the desktop info on logout", async () => {
    const { P } = await setup();
    P.getState().playQueue(songs(3), 0);
    await tick();
    P.getState().reset();
    await tick();
    expect(take().some(([cmd]) => cmd === "media_clear")).toBe(true);
  });
});

describe("track-change notifications", () => {
  it("'background' mode: none while focused, one when in the background", async () => {
    const { P } = await setup();
    P.getState().playQueue(songs(3), 0);
    await tick();
    expect(trackCall(take())).toMatchObject({ notify: false });
    focused = false;
    P.getState().next();
    await tick();
    expect(trackCall(take())).toMatchObject({ notify: true });
  });

  it("'always' notifies even when focused; 'off' never does", async () => {
    const { P, S } = await setup();
    S.getState().setTrackNotifications("always");
    P.getState().playQueue(songs(3), 0);
    await tick();
    expect(trackCall(take())).toMatchObject({ notify: true });
    S.getState().setTrackNotifications("off");
    focused = false;
    P.getState().next();
    await tick();
    expect(trackCall(take())).toMatchObject({ notify: false });
  });

  it("no repeat notification for repeat-one loops", async () => {
    const { P, S } = await setup();
    S.getState().setTrackNotifications("always");
    P.getState().playQueue(songs(3), 0);
    P.getState().cycleRepeat();
    P.getState().cycleRepeat();
    await tick();
    take();
    P.getState().next(true);
    await tick();
    expect(trackCall(take())).toMatchObject({ notify: false });
  });
});

describe("media keys", () => {
  it("control the player", async () => {
    const { P } = await setup();
    P.getState().playQueue(songs(3), 0);
    await tick();
    mediaKey({ action: "toggle" });
    expect(P.getState().isPlaying).toBe(false);
    mediaKey({ action: "play" });
    expect(P.getState().isPlaying).toBe(true);
    mediaKey({ action: "next" });
    expect(P.getState().currentIndex).toBe(1);
    mediaKey({ action: "previous" });
    expect(P.getState().currentIndex).toBe(0);
  });

  it("seek by / to, clamped to the track length", async () => {
    const { P } = await setup();
    P.getState().playQueue(songs(3), 0);
    P.getState().setCurrentTime(50);
    mediaKey({ action: "seekBy", seconds: -5 });
    expect(P.getState().seekRequest).toBe(45);
    P.getState().clearSeekRequest();
    mediaKey({ action: "seekBy", seconds: 500 });
    expect(P.getState().seekRequest).toBe(200);
    P.getState().clearSeekRequest();
    mediaKey({ action: "seekTo", seconds: 30 });
    expect(P.getState().seekRequest).toBe(30);
  });

  it("are ignored with an empty queue", async () => {
    const { P } = await setup();
    mediaKey({ action: "play" });
    expect(P.getState().isPlaying).toBe(false);
  });
});
