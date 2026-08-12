import { describe, it, expect, beforeEach } from "vitest";
import { usePlayerStore } from "./playerStore";
import type { SubsonicSong } from "../types/subsonic";

describe("usePlayerStore", () => {
  beforeEach(() => {
    // Reset store state before each test
    usePlayerStore.setState({
      originalQueue: [],
      queue: [],
      currentIndex: -1,
      isPlaying: false,
      shuffle: false,
      repeat: "off",
      seekRequest: null,
    });
  });

  describe("next() action", () => {
    it("should reset seekRequest to 0 when auto=true and repeat='one'", () => {
      const mockSong: SubsonicSong = {
        id: "song1",
        title: "Test Song",
        artist: "Test Artist",
      };

      // Set up the store state
      usePlayerStore.getState().playQueue([mockSong], 0);

      // Ensure the repeat mode is 'one'
      usePlayerStore.setState({ repeat: "one" });

      // Action: Call next(true)
      usePlayerStore.getState().next(true);

      // Verify the state
      const state = usePlayerStore.getState();
      expect(state.seekRequest).toBe(0);
      expect(state.currentIndex).toBe(0); // The track should not change
    });
  });
});
