import { beforeEach, describe, expect, it, vi } from "vitest";
import { setDesktopApp, songs, tick } from "../../test/helpers";

type Args = Record<string, unknown>;
interface Entry {
  key: number;
  path: string | null;
  url: string;
}

const bridge = vi.hoisted(() => ({
  calls: [] as [string, Record<string, unknown>][],
  handlers: new Map<string, (event: { payload: unknown }) => void>(),
  onCall: (_cmd: string, _args: Record<string, unknown>) => {},
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (cmd: string, args: Record<string, unknown> = {}) => {
    bridge.calls.push([cmd, args]);
    bridge.onCall(cmd, args);
  }),
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (name: string, fn: (event: { payload: unknown }) => void) => {
    bridge.handlers.set(name, fn);
    return () => bridge.handlers.delete(name);
  }),
}));
const scrobble = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../../api/subsonic", async (original) => {
  const real = await original<typeof import("../../api/subsonic")>();
  return { ...real, subsonicApi: { ...real.subsonicApi, scrobble } };
});

const emit = (name: string, payload: unknown) => bridge.handlers.get(name)?.({ payload });

/** Behaves like src-tauri/src/audio.rs plus mpv, with songs that end on demand. */
class FakeMpv {
  now: Entry | null = null;
  next: Entry | null = null;
  paused = false;
  length = 200;
  /** Things that can't be played (path or part of the URL). */
  bad: string[] = [];

  handle(cmd: string, args: Args) {
    if (cmd === "audio_play") {
      this.next = null;
      this.start(args as unknown as Entry);
    } else if (cmd === "audio_set_next") {
      this.next = args.key ? (args as unknown as Entry) : null;
    } else if (cmd === "audio_stop") {
      this.now = this.next = null;
    } else if (cmd === "audio_pause") this.paused = true;
    else if (cmd === "audio_resume") this.paused = false;
  }

  start(entry: Entry) {
    this.now = entry;
    setTimeout(() => {
      emit("audio://started", { key: entry.key });
      const source = entry.path ?? entry.url;
      if (this.bad.some((b) => source.includes(b))) {
        this.now = null;
        emit("audio://load-failed", { key: entry.key, message: "bad" });
      } else {
        emit("audio://duration", { key: entry.key, value: this.length });
      }
    });
  }

  /** The current song plays to its end. */
  async finish() {
    const { now, next } = this;
    this.next = null;
    if (next) this.start(next);
    else {
      this.now = null;
      emit("audio://ended", { key: now!.key });
    }
    await tick(5);
  }

  position(value: number) {
    emit("audio://position", { key: this.now!.key, value });
  }
}

const idIn = (entry: Entry | null) =>
  entry && new URL(entry.url).searchParams.get("id");
const count = (cmd: string) => bridge.calls.filter(([c]) => c === cmd).length;

let mpv: FakeMpv;

async function setup() {
  const { useAuthStore } = await import("../../store/authStore");
  useAuthStore.setState({
    status: "ready",
    isConfigured: true,
    credentials: { serverUrl: "https://music.example.com", username: "u", password: "p" },
  });
  const { usePlayerStore, autoNextIndex } = await import("../../store/playerStore");
  const { useOfflineStore } = await import("../../store/offlineStore");
  const { startNativePlayback } = await import("../nativePlayback");
  const stop = startNativePlayback();
  await tick(5);
  bridge.calls.length = 0;
  const P = usePlayerStore;
  const playing = () => P.getState().currentTrack()?.id;
  /** What the store would play next must be what mpv has lined up. */
  const inStep = async () => {
    await tick(5);
    const s = P.getState();
    const index = autoNextIndex(s);
    expect(idIn(mpv.now)).toBe(playing());
    expect(idIn(mpv.next)).toBe(index === null ? null : s.queue[index].id);
  };
  const save = (id: string, path = `/offline/${id}.flac`) =>
    useOfflineStore.setState((s) => ({
      tracks: { ...s.tracks, [id]: { status: "downloaded", path, song: songs(1)[0] } },
    }));
  return { P, stop, playing, inStep, save, useOfflineStore };
}

beforeEach(() => {
  setDesktopApp(true);
  bridge.calls.length = 0;
  bridge.handlers.clear();
  scrobble.mockClear();
  mpv = new FakeMpv();
  bridge.onCall = (cmd, args) => mpv.handle(cmd, args);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("downloaded songs", () => {
  it("play from disk, for the current and the lined-up song", async () => {
    const { P, save } = await setup();
    save("s1");
    save("s2");
    P.getState().playQueue(songs(3), 0);
    await tick(5);
    expect(mpv.now?.path).toBe("/offline/s1.flac");
    expect(mpv.next?.path).toBe("/offline/s2.flac");
    await mpv.finish();
    expect(mpv.next).toMatchObject({ path: null });
    expect(idIn(mpv.next)).toBe("s3");
  });

  it("stream instead when the file won't play, without skipping the song", async () => {
    const { P, save, playing, inStep } = await setup();
    save("s1");
    save("s2");
    mpv.bad = ["/offline/"];
    P.getState().playQueue(songs(3), 0);
    await tick(10);
    expect(playing()).toBe("s1");
    expect(mpv.now?.path).toBeNull();
    await mpv.finish(); // the lined-up file is broken too
    await tick(10);
    expect(playing()).toBe("s2");
    expect(mpv.now?.path).toBeNull();
    await inStep();
  });

  it("play all the way through with the server unreachable", async () => {
    const { P, save, playing } = await setup();
    ["s1", "s2", "s3"].forEach((id) => save(id));
    mpv.bad = ["https://"];
    P.getState().playQueue(songs(3), 0);
    await tick(5);
    for (const id of ["s1", "s2", "s3"]) {
      expect(playing()).toBe(id);
      expect(mpv.now?.path).toBe(`/offline/${id}.flac`);
      await mpv.finish();
    }
    expect(P.getState().trackFinished).toBe(true);
    expect(count("audio_play")).toBe(1);
  });

  it("are picked up for the lined-up song as they come and go", async () => {
    const { P, save, useOfflineStore } = await setup();
    P.getState().playQueue(songs(2), 0);
    await tick(5);
    expect(mpv.next?.path).toBeNull();
    save("s2");
    await tick(5);
    expect(mpv.next?.path).toBe("/offline/s2.flac");
    await useOfflineStore.getState().remove("s2");
    await tick(5);
    expect(mpv.next?.path).toBeNull();
    expect(count("audio_play")).toBe(1);
  });
});

describe("moving on by itself", () => {
  it("updates the player without reloading anything", async () => {
    const { P, playing, inStep } = await setup();
    P.getState().playQueue(songs(3), 0);
    await tick(5);
    const token = P.getState().playToken;
    await mpv.finish();
    expect(playing()).toBe("s2");
    expect(P.getState()).toMatchObject({ isPlaying: true, duration: 200, playToken: token + 1 });
    expect(count("audio_play")).toBe(1);
    expect(count("audio_seek")).toBe(0);
    await inStep();
  });

  it("stops at the end of the queue, and Play starts the last song again", async () => {
    const { P, playing } = await setup();
    P.getState().playQueue(songs(2), 0);
    await tick(5);
    await mpv.finish();
    await mpv.finish();
    expect(P.getState()).toMatchObject({ isPlaying: false, trackFinished: true });
    P.getState().play();
    await tick(5);
    expect(playing()).toBe("s2");
    expect(idIn(mpv.now)).toBe("s2");
    expect(mpv.paused).toBe(false);
  });

  it("loops with repeat one and repeat all", async () => {
    const { P, playing } = await setup();
    P.getState().playQueue(songs(2), 1);
    P.getState().cycleRepeat(); // all
    await tick(5);
    await mpv.finish();
    expect(playing()).toBe("s1");
    P.getState().cycleRepeat(); // one
    await tick(5);
    await mpv.finish();
    await mpv.finish();
    expect(playing()).toBe("s1");
    P.getState().cycleRepeat(); // off
    await tick(5);
    await mpv.finish();
    expect(playing()).toBe("s2");
    expect(count("audio_play")).toBe(1);
  });

  it("stays paused if pause was pressed at that very moment", async () => {
    const { P, playing } = await setup();
    P.getState().playQueue(songs(3), 0);
    await tick(5);
    const finishing = mpv.finish();
    P.getState().pause();
    await finishing;
    expect(playing()).toBe("s2");
    expect(P.getState().isPlaying).toBe(false);
    expect(mpv.paused).toBe(true);
  });
});

describe("the lined-up song stays correct", () => {
  it("through queue, shuffle and repeat changes and skipping", async () => {
    const { P, inStep } = await setup();
    const s = () => P.getState();
    s().playQueue(songs(6), 1);
    await inStep();
    s().reorderQueue(5, 2);
    await inStep();
    s().reorderQueue(1, 4);
    await inStep();
    s().removeFromQueue(s().queue[s().currentIndex + 1].queueId);
    await inStep();
    s().addToQueue(songs(1, "x")[0]);
    await inStep();
    for (let i = 0; i < 6; i++) {
      s().toggleShuffle();
      await inStep();
      s().cycleRepeat();
      await inStep();
    }
    expect(count("audio_play")).toBe(1);
    s().next();
    await inStep();
    s().prev();
    await inStep();
    s().jumpTo(3);
    await inStep();
    s().removeFromQueue(s().queue[3].queueId); // the playing one
    await inStep();
    expect(count("audio_play")).toBe(5);
  });

  it("when a song is added after the last one", async () => {
    const { P, inStep } = await setup();
    P.getState().playQueue(songs(1), 0);
    await inStep();
    P.getState().addToQueue(songs(1, "x")[0]);
    await inStep();
    expect(idIn(mpv.next)).toBe("x1");
  });

  it("when mpv moved on just before hearing of the change", async () => {
    const { P, playing, inStep } = await setup();
    P.getState().playQueue(songs(4), 0);
    await tick(5);
    const old = mpv.next!;
    P.getState().reorderQueue(3, 1); // s4 is next now
    mpv.now = old;
    mpv.next = null;
    emit("audio://started", { key: old.key });
    await inStep();
    expect(playing()).toBe("s4");
  });

  it("when the only following song was removed just too late", async () => {
    const { P } = await setup();
    P.getState().playQueue(songs(2), 0);
    await tick(5);
    const old = mpv.next!;
    P.getState().removeFromQueue(P.getState().queue[1].queueId);
    mpv.now = old;
    emit("audio://started", { key: old.key });
    await tick(5);
    expect(mpv.now).toBeNull();
    expect(P.getState()).toMatchObject({ isPlaying: false, trackFinished: true });
  });
});

describe("everything else still works", () => {
  it("ignores late events of a song that was replaced", async () => {
    const { P } = await setup();
    P.getState().playQueue(songs(3), 0);
    await tick(5);
    const old = mpv.now!;
    P.getState().next();
    await tick(5);
    emit("audio://position", { key: old.key, value: 150 });
    emit("audio://ended", { key: old.key });
    emit("audio://load-failed", { key: old.key, message: "late" });
    await tick(5);
    expect(P.getState()).toMatchObject({ currentIndex: 1, currentTime: 0, isPlaying: true });
  });

  it("skips failed songs and gives up when nothing plays", async () => {
    const { P, playing, inStep } = await setup();
    mpv.bad = ["id=s2"];
    P.getState().playQueue(songs(3), 0);
    await tick(5);
    await mpv.finish();
    await tick(20);
    expect(playing()).toBe("s3");
    await inStep();

    mpv.bad = ["https://"];
    P.getState().playQueue(songs(20), 0);
    await tick(80);
    expect(P.getState()).toMatchObject({ currentIndex: 4, isPlaying: false, trackFinished: true });
    mpv.bad = [];
    P.getState().play();
    await inStep();
    expect(P.getState().isPlaying).toBe(true);
  });

  it("resumes a restored queue only on Play, at the saved position", async () => {
    const { savePlayer } = await import("../../store/playerPersistence");
    const queue = songs(3).map((s) => ({ ...s, queueId: `q-${s.id}` }));
    savePlayer({
      queue, originalOrder: null, currentIndex: 1, position: 42,
      shuffle: false, repeat: "off", volume: 0.5,
    });
    const { P, inStep } = await setup();
    expect(mpv.now).toBeNull();
    P.getState().play();
    await inStep();
    expect(bridge.calls).toContainEqual(["audio_seek", { seconds: 42 }]);
    expect(bridge.calls).toContainEqual(["audio_set_volume", { level: 0.5 }]);
    await mpv.finish();
    expect(count("audio_seek")).toBe(1);
  });

  it("counts plays and updates desktop info for songs mpv moved on to", async () => {
    vi.stubGlobal("document", { hasFocus: () => false });
    const { P } = await setup();
    const { startScrobbler } = await import("../../hooks/useScrobbler");
    const { startMediaControls } = await import("../../hooks/useMediaControls");
    startScrobbler();
    startMediaControls();
    P.getState().cycleRepeat();
    P.getState().cycleRepeat(); // one: the same song must count twice
    P.getState().playQueue(songs(2), 0);
    await tick(5);
    const listen = () => {
      for (let t = 0; t <= 110; t++) mpv.position(t);
    };
    listen();
    await mpv.finish();
    listen();
    P.getState().cycleRepeat(); // off
    await tick(5);
    await mpv.finish();
    listen();
    const counted = (scrobble.mock.calls as unknown as [unknown, string, boolean][])
      .filter(([, , submission]) => submission)
      .map(([, id]) => id);
    expect(counted).toEqual(["s1", "s1", "s2"]);
    const notified = bridge.calls
      .filter(([cmd, a]) => cmd === "media_set_track" && a.notify)
      .map(([, a]) => (a.track as { title: string }).title);
    expect(notified).toEqual(["S1", "S2"]);
  });

  it("stops mpv on logout and when the player goes away", async () => {
    const { P, stop } = await setup();
    P.getState().playQueue(songs(2), 0);
    await tick(5);
    P.getState().reset();
    await tick(5);
    expect(mpv.now).toBeNull();
    stop();
    await tick(5);
    expect(count("audio_stop")).toBe(2);
    expect(bridge.handlers.size).toBe(0);
  });
});
