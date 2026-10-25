import { describe, expect, it } from "vitest";
import { songs } from "../../test/helpers";

async function loadPlayer() {
  return (await import("../playerStore")).usePlayerStore;
}

describe("queue basics", () => {
  it("starts empty", async () => {
    const s = (await loadPlayer()).getState();
    expect(s.queue).toHaveLength(0);
    expect(s.currentIndex).toBe(-1);
    expect(s.volume).toBe(0.8);
  });

  it("plays a list in order from the clicked track", async () => {
    const P = await loadPlayer();
    P.getState().playQueue(songs(6), 2);
    const s = P.getState();
    expect(s.currentIndex).toBe(2);
    expect(s.queue[2].id).toBe("s3");
    expect(s.isPlaying).toBe(true);
  });

  it("next / prev / jumpTo move and reload", async () => {
    const P = await loadPlayer();
    P.getState().playQueue(songs(6), 2);
    const token = P.getState().playToken;
    P.getState().next();
    expect(P.getState().currentIndex).toBe(3);
    expect(P.getState().playToken).toBe(token + 1);
    P.getState().prev();
    expect(P.getState().currentIndex).toBe(2);
    P.getState().jumpTo(5);
    expect(P.getState().currentIndex).toBe(5);
  });

  it("prev on the first track seeks to 0 while playing", async () => {
    const P = await loadPlayer();
    P.getState().playQueue(songs(3), 0);
    P.getState().prev();
    expect(P.getState().seekRequest).toBe(0);
  });

  it("reorder and remove keep the current track", async () => {
    const P = await loadPlayer();
    P.getState().playQueue(songs(12), 5);
    const current = P.getState().queue[5].queueId;
    P.getState().reorderQueue(10, 6);
    expect(P.getState().queue[5].queueId).toBe(current);
    const token = P.getState().playToken;
    P.getState().removeFromQueue(P.getState().queue[7].queueId);
    expect(P.getState().queue).toHaveLength(11);
    expect(P.getState().currentIndex).toBe(5);
    expect(P.getState().playToken).toBe(token);
  });

  it("add to queue appends", async () => {
    const P = await loadPlayer();
    P.getState().playQueue(songs(2), 0);
    P.getState().addToQueue(songs(1, "x")[0]);
    expect(P.getState().queue.at(-1)?.id).toBe("x1");
  });

  it("reset (logout) clears everything", async () => {
    const P = await loadPlayer();
    P.getState().playQueue(songs(3), 1);
    P.getState().reset();
    const s = P.getState();
    expect(s.queue).toHaveLength(0);
    expect(s.currentIndex).toBe(-1);
    expect(s.isPlaying).toBe(false);
  });
});

describe("repeat and end of queue", () => {
  it("repeat-one reloads the track instead of seeking", async () => {
    const P = await loadPlayer();
    P.getState().playQueue(songs(3), 0);
    P.getState().cycleRepeat();
    P.getState().cycleRepeat();
    expect(P.getState().repeat).toBe("one");
    const token = P.getState().playToken;
    P.getState().next(true);
    expect(P.getState().playToken).toBe(token + 1);
    expect(P.getState().currentIndex).toBe(0);
    expect(P.getState().seekRequest).toBeNull();
  });

  it("repeat-all on a one-song queue reloads it", async () => {
    const P = await loadPlayer();
    P.getState().playQueue(songs(1), 0);
    P.getState().cycleRepeat();
    const token = P.getState().playToken;
    P.getState().next(true);
    expect(P.getState().playToken).toBe(token + 1);
    expect(P.getState().isPlaying).toBe(true);
  });

  it("stops at the end, and Play restarts the last track", async () => {
    const P = await loadPlayer();
    P.getState().playQueue(songs(3), 2);
    P.getState().next(true);
    expect(P.getState().isPlaying).toBe(false);
    expect(P.getState().trackFinished).toBe(true);
    const token = P.getState().playToken;
    P.getState().togglePlay();
    expect(P.getState().isPlaying).toBe(true);
    expect(P.getState().playToken).toBe(token + 1);
    expect(P.getState().currentIndex).toBe(2);
  });

  it("ordinary pause/resume doesn't reload", async () => {
    const P = await loadPlayer();
    P.getState().playQueue(songs(3), 0);
    const token = P.getState().playToken;
    P.getState().togglePlay();
    P.getState().togglePlay();
    expect(P.getState().isPlaying).toBe(true);
    expect(P.getState().playToken).toBe(token);
  });

  it("seeking while nothing is loaded sets the resume point instead", async () => {
    const P = await loadPlayer();
    P.getState().playQueue(songs(2), 1);
    P.getState().next(true);
    P.getState().requestSeek(42);
    expect(P.getState().seekRequest).toBeNull();
    expect(P.getState().resumeAt).toBe(42);
    P.getState().play();
    expect(P.getState().currentTime).toBe(42);
    expect(P.getState().consumeResume()).toBe(42);
    expect(P.getState().resumeAt).toBeNull();
  });
});

describe("shuffle", () => {
  const ids = (P: Awaited<ReturnType<typeof loadPlayer>>) => P.getState().queue.map((q) => q.id);

  it("Shuffle button queues everything in random order", async () => {
    const P = await loadPlayer();
    const list = songs(40, "b");
    P.getState().playShuffled(list);
    expect(P.getState().shuffle).toBe(true);
    expect(P.getState().currentIndex).toBe(0);
    expect(new Set(ids(P)).size).toBe(40);
    expect(ids(P).join()).not.toBe(list.map((s) => s.id).join());
  });

  it("clicking a track with shuffle on plays it first, with all others after", async () => {
    const P = await loadPlayer();
    P.getState().toggleShuffle();
    P.getState().playQueue(songs(40, "b"), 30);
    expect(P.getState().currentIndex).toBe(0);
    expect(P.getState().queue[0].id).toBe("b31");
    expect(new Set(ids(P)).size).toBe(40);
  });

  it("turning shuffle off restores the original order at the current track", async () => {
    const P = await loadPlayer();
    P.getState().toggleShuffle();
    P.getState().playQueue(songs(40, "b"), 30);
    P.getState().toggleShuffle();
    expect(P.getState().shuffle).toBe(false);
    expect(P.getState().currentIndex).toBe(30);
    expect(P.getState().queue[0].id).toBe("b1");
  });

  it("turning shuffle on mid-queue keeps the current track first", async () => {
    const P = await loadPlayer();
    P.getState().playQueue(songs(40, "b"), 30);
    P.getState().toggleShuffle();
    expect(P.getState().currentIndex).toBe(0);
    expect(P.getState().queue[0].id).toBe("b31");
    expect(P.getState().queue).toHaveLength(40);
  });
});
