import { describe, it, expect, beforeEach } from "vitest";
import { usePlayerStore } from "./playerStore";
import type { SubsonicSong } from "../types/subsonic";

describe("playerStore - reorderQueue", () => {
  const mockSongs: SubsonicSong[] = [
    { id: "1", title: "Song 1", artist: "Artist 1", albumId: "a1", duration: 100 } as SubsonicSong,
    { id: "2", title: "Song 2", artist: "Artist 2", albumId: "a1", duration: 100 } as SubsonicSong,
    { id: "3", title: "Song 3", artist: "Artist 3", albumId: "a1", duration: 100 } as SubsonicSong,
    { id: "4", title: "Song 4", artist: "Artist 4", albumId: "a1", duration: 100 } as SubsonicSong,
    { id: "5", title: "Song 5", artist: "Artist 5", albumId: "a1", duration: 100 } as SubsonicSong,
  ];

  beforeEach(() => {
    // Reset state before each test
    usePlayerStore.setState(usePlayerStore.getInitialState());
  });

  it("should do nothing if fromIndex is out of bounds", () => {
    const store = usePlayerStore.getState();
    store.playQueue(mockSongs, 0);

    const initialQueue = [...usePlayerStore.getState().queue];
    const initialCurrentIndex = usePlayerStore.getState().currentIndex;

    usePlayerStore.getState().reorderQueue(-1, 2);
    expect(usePlayerStore.getState().queue).toEqual(initialQueue);
    expect(usePlayerStore.getState().currentIndex).toBe(initialCurrentIndex);

    usePlayerStore.getState().reorderQueue(5, 2);
    expect(usePlayerStore.getState().queue).toEqual(initialQueue);
    expect(usePlayerStore.getState().currentIndex).toBe(initialCurrentIndex);
  });

  it("should do nothing if toIndex is out of bounds", () => {
    const store = usePlayerStore.getState();
    store.playQueue(mockSongs, 0);

    const initialQueue = [...usePlayerStore.getState().queue];
    const initialCurrentIndex = usePlayerStore.getState().currentIndex;

    usePlayerStore.getState().reorderQueue(2, -1);
    expect(usePlayerStore.getState().queue).toEqual(initialQueue);
    expect(usePlayerStore.getState().currentIndex).toBe(initialCurrentIndex);

    usePlayerStore.getState().reorderQueue(2, 5);
    expect(usePlayerStore.getState().queue).toEqual(initialQueue);
    expect(usePlayerStore.getState().currentIndex).toBe(initialCurrentIndex);
  });

  it("should do nothing if fromIndex equals toIndex", () => {
    const store = usePlayerStore.getState();
    store.playQueue(mockSongs, 0);

    const initialQueue = [...usePlayerStore.getState().queue];
    const initialCurrentIndex = usePlayerStore.getState().currentIndex;

    usePlayerStore.getState().reorderQueue(2, 2);
    expect(usePlayerStore.getState().queue).toEqual(initialQueue);
    expect(usePlayerStore.getState().currentIndex).toBe(initialCurrentIndex);
  });

  it("should update currentIndex if fromIndex equals currentIndex", () => {
    const store = usePlayerStore.getState();
    store.playQueue(mockSongs, 2); // currentIndex is 2 (Song 3)

    usePlayerStore.getState().reorderQueue(2, 4); // Move Song 3 to index 4

    const state = usePlayerStore.getState();
    expect(state.currentIndex).toBe(4);
    expect(state.queue[4].id).toBe("3");
  });

  it("should decrement currentIndex if an item before it is moved after it", () => {
    const store = usePlayerStore.getState();
    store.playQueue(mockSongs, 2); // currentIndex is 2 (Song 3)

    usePlayerStore.getState().reorderQueue(0, 3); // Move Song 1 to index 3

    const state = usePlayerStore.getState();
    expect(state.currentIndex).toBe(1);
    expect(state.queue[1].id).toBe("3");
  });

  it("should increment currentIndex if an item after it is moved before it", () => {
    const store = usePlayerStore.getState();
    store.playQueue(mockSongs, 2); // currentIndex is 2 (Song 3)

    usePlayerStore.getState().reorderQueue(4, 1); // Move Song 5 to index 1

    const state = usePlayerStore.getState();
    expect(state.currentIndex).toBe(3);
    expect(state.queue[3].id).toBe("3");
  });

  it("should not change currentIndex if both fromIndex and toIndex are before it", () => {
    const store = usePlayerStore.getState();
    store.playQueue(mockSongs, 3); // currentIndex is 3 (Song 4)

    usePlayerStore.getState().reorderQueue(0, 2); // Move Song 1 to index 2

    const state = usePlayerStore.getState();
    expect(state.currentIndex).toBe(3);
    expect(state.queue[3].id).toBe("4");
  });

  it("should not change currentIndex if both fromIndex and toIndex are after it", () => {
    const store = usePlayerStore.getState();
    store.playQueue(mockSongs, 1); // currentIndex is 1 (Song 2)

    usePlayerStore.getState().reorderQueue(4, 2); // Move Song 5 to index 2

    const state = usePlayerStore.getState();
    expect(state.currentIndex).toBe(1);
    expect(state.queue[1].id).toBe("2");
  });

  it("should correctly reorder items in the queue array", () => {
    const store = usePlayerStore.getState();
    store.playQueue(mockSongs, 0);

    usePlayerStore.getState().reorderQueue(1, 3); // Move Song 2 (index 1) to index 3

    const state = usePlayerStore.getState();
    expect(state.queue.map((item) => item.id)).toEqual(["1", "3", "4", "2", "5"]);
  });
});
