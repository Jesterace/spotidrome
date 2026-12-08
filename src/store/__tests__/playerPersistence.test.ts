import { describe, expect, it } from "vitest";
import { vi } from "vitest";
import { fireWindowEvent, songs } from "../../test/helpers";

const KEY = "spotidrome.player";

/** A fresh app session: new store modules, persistence running. */
async function launch() {
  vi.resetModules();
  const { usePlayerStore } = await import("../playerStore");
  const { startPlayerPersistence } = await import("../../hooks/usePlayerPersistence");
  const stop = startPlayerPersistence();
  return { P: usePlayerStore, stop };
}

describe("remembering the player between launches", () => {
  it("restores queue, song, position, volume and repeat — paused", async () => {
    const first = await launch();
    first.P.getState().playQueue(songs(6), 2);
    first.P.getState().setVolume(0.42);
    first.P.getState().cycleRepeat();
    for (let t = 0; t <= 95; t += 0.5) first.P.getState().setCurrentTime(t);
    fireWindowEvent("beforeunload");
    first.stop();

    const { P } = await launch();
    const s = P.getState();
    expect(s.currentIndex).toBe(2);
    expect(s.queue[2].id).toBe("s3");
    expect(s.isPlaying).toBe(false);
    expect(s.trackFinished).toBe(true);
    expect(s.resumeAt).toBeCloseTo(95);
    expect(s.duration).toBe(200);
    expect(s.volume).toBe(0.42);
    expect(s.repeat).toBe("all");
  });

  it("Play resumes at the saved spot; Next starts the next song from the top", async () => {
    const first = await launch();
    first.P.getState().playQueue(songs(6), 2);
    first.P.getState().setCurrentTime(60);
    fireWindowEvent("beforeunload");
    first.stop();

    const second = await launch();
    second.P.getState().play();
    expect(second.P.getState().consumeResume()).toBe(60);
    second.stop();

    const third = await launch();
    third.P.getState().next();
    expect(third.P.getState().currentIndex).toBe(3);
    expect(third.P.getState().currentTime).toBe(0);
    expect(third.P.getState().resumeAt).toBeNull();
  });

  it("restores the shuffled order, and shuffle-off still gives album order", async () => {
    const first = await launch();
    first.P.getState().playShuffled(songs(30, "b"));
    const order = first.P.getState().queue.map((q) => q.id).join();
    fireWindowEvent("beforeunload");
    first.stop();

    const { P } = await launch();
    expect(P.getState().shuffle).toBe(true);
    expect(P.getState().queue.map((q) => q.id).join()).toBe(order);
    P.getState().toggleShuffle();
    expect(P.getState().queue.map((q) => q.id)).toEqual(songs(30, "b").map((s) => s.id));
  });

  it("a finished queue resumes from the start next time", async () => {
    const first = await launch();
    first.P.getState().playQueue(songs(2), 1);
    first.P.getState().setCurrentTime(199);
    first.P.getState().next(true);
    fireWindowEvent("beforeunload");
    expect(JSON.parse(localStorage.getItem(KEY)!).position).toBe(0);
  });

  it("logout clears the saved queue", async () => {
    const first = await launch();
    first.P.getState().playQueue(songs(3), 0);
    first.P.getState().reset();
    fireWindowEvent("beforeunload");
    first.stop();
    const { P } = await launch();
    expect(P.getState().currentIndex).toBe(-1);
  });

  it("ignores corrupt saved data", async () => {
    localStorage.setItem(KEY, "{not json");
    const { P } = await launch();
    expect(P.getState().queue).toHaveLength(0);
  });
});
