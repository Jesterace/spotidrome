import { describe, it, expect, beforeEach } from "vitest";
import { usePlayerStore } from "../playerStore";
import type { SubsonicSong } from "../../types/subsonic";

const mockSong1: SubsonicSong = {
  id: "song-1",
  title: "Song 1",
  artist: "Artist 1",
  album: "Album 1",
  duration: 120,
};

const mockSong2: SubsonicSong = {
  id: "song-2",
  title: "Song 2",
  artist: "Artist 2",
  album: "Album 2",
  duration: 180,
};

const mockSong3: SubsonicSong = {
  id: "song-3",
  title: "Song 3",
  artist: "Artist 3",
  album: "Album 3",
  duration: 200,
};

describe("usePlayerStore", () => {
  beforeEach(() => {
    // Reset the store before each test
    usePlayerStore.setState({
      originalQueue: [],
      queue: [],
      currentIndex: -1,
      isPlaying: false,
      shuffle: false,
      repeat: "off",
      volume: 0.8,
      currentTime: 0,
      duration: 0,
      isQueueOpen: false,
      isNowPlayingOpen: false,
      seekRequest: null,
    });
  });

  it("should initialize with correct default state", () => {
    const state = usePlayerStore.getState();
    expect(state.queue).toEqual([]);
    expect(state.originalQueue).toEqual([]);
    expect(state.currentIndex).toBe(-1);
    expect(state.isPlaying).toBe(false);
    expect(state.shuffle).toBe(false);
    expect(state.repeat).toBe("off");
    expect(state.volume).toBe(0.8);
    expect(state.currentTime).toBe(0);
    expect(state.duration).toBe(0);
    expect(state.isQueueOpen).toBe(false);
    expect(state.isNowPlayingOpen).toBe(false);
    expect(state.seekRequest).toBeNull();
  });

  it("should play a queue of songs and set originalQueue, queue, currentIndex, isPlaying", () => {
    usePlayerStore.getState().playQueue([mockSong1, mockSong2], 0);

    const state = usePlayerStore.getState();
    expect(state.originalQueue.length).toBe(2);
    expect(state.queue.length).toBe(2);
    expect(state.originalQueue[0].id).toBe(mockSong1.id);
    expect(state.originalQueue[1].id).toBe(mockSong2.id);
    expect(state.currentIndex).toBe(0);
    expect(state.isPlaying).toBe(true);
    expect(state.currentTime).toBe(0);

    // Check if queueId is generated
    expect(state.queue[0].queueId).toBeDefined();
    expect(state.queue[1].queueId).toBeDefined();
  });

  it("should start playing from a specific index", () => {
    usePlayerStore.getState().playQueue([mockSong1, mockSong2, mockSong3], 1);

    const state = usePlayerStore.getState();
    expect(state.currentIndex).toBe(1);
    expect(state.isPlaying).toBe(true);
    expect(state.currentTrack()?.id).toBe(mockSong2.id);
  });

  it("should return correct current track", () => {
    expect(usePlayerStore.getState().currentTrack()).toBeUndefined();

    usePlayerStore.getState().playQueue([mockSong1], 0);
    expect(usePlayerStore.getState().currentTrack()?.id).toBe(mockSong1.id);
  });

  it("should add a song to the queue", () => {
    usePlayerStore.getState().playQueue([mockSong1], 0);
    usePlayerStore.getState().addToQueue(mockSong2);

    const state = usePlayerStore.getState();
    expect(state.originalQueue.length).toBe(2);
    expect(state.queue.length).toBe(2);
    expect(state.queue[1].id).toBe(mockSong2.id);
    expect(state.queue[1].queueId).toBeDefined();
  });


  describe("playback controls", () => {
    it("should toggle play/pause", () => {
      usePlayerStore.getState().playQueue([mockSong1], 0);
      expect(usePlayerStore.getState().isPlaying).toBe(true);

      usePlayerStore.getState().togglePlay();
      expect(usePlayerStore.getState().isPlaying).toBe(false);

      usePlayerStore.getState().togglePlay();
      expect(usePlayerStore.getState().isPlaying).toBe(true);
    });

    it("should explicity play and pause", () => {
      usePlayerStore.getState().playQueue([mockSong1], 0);

      usePlayerStore.getState().pause();
      expect(usePlayerStore.getState().isPlaying).toBe(false);

      usePlayerStore.getState().play();
      expect(usePlayerStore.getState().isPlaying).toBe(true);
    });
  });

  describe("navigation", () => {
    it("should navigate to next track", () => {
      usePlayerStore.getState().playQueue([mockSong1, mockSong2], 0);

      usePlayerStore.getState().next();
      expect(usePlayerStore.getState().currentIndex).toBe(1);
      expect(usePlayerStore.getState().currentTrack()?.id).toBe(mockSong2.id);
    });

    it("should stop playing if auto next and repeat is off and at end of queue", () => {
      usePlayerStore.getState().playQueue([mockSong1], 0);

      usePlayerStore.getState().next(true); // auto next
      expect(usePlayerStore.getState().isPlaying).toBe(false);
      expect(usePlayerStore.getState().currentIndex).toBe(0); // doesn't advance
    });

    it("should not advance if manual next and at end of queue (repeat off)", () => {
      usePlayerStore.getState().playQueue([mockSong1], 0);

      usePlayerStore.getState().next(false); // manual next
      expect(usePlayerStore.getState().currentIndex).toBe(0); // doesn't advance
    });

    it("should loop to beginning if next and repeat is all and at end of queue", () => {
      usePlayerStore.getState().playQueue([mockSong1, mockSong2], 1);
      usePlayerStore.setState({ repeat: "all" });

      usePlayerStore.getState().next();
      expect(usePlayerStore.getState().currentIndex).toBe(0);
      expect(usePlayerStore.getState().currentTrack()?.id).toBe(mockSong1.id);
    });

    it("should request seek to 0 if auto next and repeat is one", () => {
      usePlayerStore.getState().playQueue([mockSong1, mockSong2], 0);
      usePlayerStore.setState({ repeat: "one" });

      usePlayerStore.getState().next(true); // auto next
      expect(usePlayerStore.getState().currentIndex).toBe(0); // doesn't advance
      expect(usePlayerStore.getState().seekRequest).toBe(0);
    });

    it("should advance if manual next and repeat is one", () => {
      usePlayerStore.getState().playQueue([mockSong1, mockSong2], 0);
      usePlayerStore.setState({ repeat: "one" });

      usePlayerStore.getState().next(false); // manual next
      expect(usePlayerStore.getState().currentIndex).toBe(1);
    });

    it("should navigate to previous track", () => {
      usePlayerStore.getState().playQueue([mockSong1, mockSong2], 1);

      usePlayerStore.getState().prev();
      expect(usePlayerStore.getState().currentIndex).toBe(0);
      expect(usePlayerStore.getState().currentTrack()?.id).toBe(mockSong1.id);
    });

    it("should seek to 0 if prev is called at the beginning of queue and repeat is off", () => {
      usePlayerStore.getState().playQueue([mockSong1, mockSong2], 0);

      usePlayerStore.getState().prev();
      expect(usePlayerStore.getState().currentIndex).toBe(0); // doesn't go back
      expect(usePlayerStore.getState().seekRequest).toBe(0);
    });

    it("should loop to end if prev is called at the beginning of queue and repeat is all", () => {
      usePlayerStore.getState().playQueue([mockSong1, mockSong2], 0);
      usePlayerStore.setState({ repeat: "all" });

      usePlayerStore.getState().prev();
      expect(usePlayerStore.getState().currentIndex).toBe(1);
      expect(usePlayerStore.getState().currentTrack()?.id).toBe(mockSong2.id);
    });

    it("should jump to a specific queue index", () => {
      usePlayerStore.getState().playQueue([mockSong1, mockSong2, mockSong3], 0);

      usePlayerStore.getState().jumpTo(2);
      expect(usePlayerStore.getState().currentIndex).toBe(2);
      expect(usePlayerStore.getState().currentTrack()?.id).toBe(mockSong3.id);
    });

    it("should set current time", () => {
      usePlayerStore.getState().setCurrentTime(42);
      expect(usePlayerStore.getState().currentTime).toBe(42);
    });

    it("should set duration", () => {
      usePlayerStore.getState().setDuration(240);
      expect(usePlayerStore.getState().duration).toBe(240);
    });

    it("should request seek and clear seek request", () => {
      usePlayerStore.getState().requestSeek(60);
      expect(usePlayerStore.getState().seekRequest).toBe(60);
      expect(usePlayerStore.getState().currentTime).toBe(60);

      usePlayerStore.getState().clearSeekRequest();
      expect(usePlayerStore.getState().seekRequest).toBeNull();
    });
  });

  describe("queue management", () => {
    it("should remove from queue and adjust currentIndex if removed index is before current", () => {
      usePlayerStore.getState().playQueue([mockSong1, mockSong2, mockSong3], 1); // playing song 2

      const q = usePlayerStore.getState().queue;
      const qIdToRemove = q[0].queueId; // removing song 1

      usePlayerStore.getState().removeFromQueue(qIdToRemove);

      const state = usePlayerStore.getState();
      expect(state.queue.length).toBe(2);
      expect(state.queue[0].id).toBe(mockSong2.id); // song 2 is now at index 0
      expect(state.currentIndex).toBe(0); // index updated to match song 2
      expect(state.currentTrack()?.id).toBe(mockSong2.id);
    });

    it("should remove from queue and keep currentIndex if removed index is after current", () => {
      usePlayerStore.getState().playQueue([mockSong1, mockSong2, mockSong3], 0); // playing song 1

      const q = usePlayerStore.getState().queue;
      const qIdToRemove = q[2].queueId; // removing song 3

      usePlayerStore.getState().removeFromQueue(qIdToRemove);

      const state = usePlayerStore.getState();
      expect(state.queue.length).toBe(2);
      expect(state.currentIndex).toBe(0); // index remains 0
      expect(state.currentTrack()?.id).toBe(mockSong1.id);
    });

    it("should remove from queue and adjust currentIndex if removed index is current and at the end of queue", () => {
      usePlayerStore.getState().playQueue([mockSong1, mockSong2], 1); // playing song 2 (at the end)

      const q = usePlayerStore.getState().queue;
      const qIdToRemove = q[1].queueId; // removing song 2

      usePlayerStore.getState().removeFromQueue(qIdToRemove);

      const state = usePlayerStore.getState();
      expect(state.queue.length).toBe(1);
      expect(state.currentIndex).toBe(0); // index moves back
      expect(state.currentTrack()?.id).toBe(mockSong1.id);
    });

    it("should gracefully handle remove when item is not found", () => {
      usePlayerStore.getState().playQueue([mockSong1], 0);

      usePlayerStore.getState().removeFromQueue("non-existent-id");

      const state = usePlayerStore.getState();
      expect(state.queue.length).toBe(1);
    });

    it("should reorder queue and update currentIndex if current item is moved", () => {
      usePlayerStore.getState().playQueue([mockSong1, mockSong2, mockSong3], 1); // playing song 2

      // move song 2 to index 2
      usePlayerStore.getState().reorderQueue(1, 2);

      const state = usePlayerStore.getState();
      expect(state.queue[2].id).toBe(mockSong2.id);
      expect(state.currentIndex).toBe(2); // index tracks the moved item
      expect(state.currentTrack()?.id).toBe(mockSong2.id);
    });

    it("should reorder queue and update currentIndex if an item is moved from before to after current", () => {
      usePlayerStore.getState().playQueue([mockSong1, mockSong2, mockSong3], 1); // playing song 2

      // move song 1 to index 2
      usePlayerStore.getState().reorderQueue(0, 2);

      const state = usePlayerStore.getState();
      expect(state.queue[2].id).toBe(mockSong1.id);
      expect(state.currentIndex).toBe(0); // index shifts back because an item before it moved after it
      expect(state.currentTrack()?.id).toBe(mockSong2.id);
    });

    it("should reorder queue and update currentIndex if an item is moved from after to before current", () => {
      usePlayerStore.getState().playQueue([mockSong1, mockSong2, mockSong3], 1); // playing song 2

      // move song 3 to index 0
      usePlayerStore.getState().reorderQueue(2, 0);

      const state = usePlayerStore.getState();
      expect(state.queue[0].id).toBe(mockSong3.id);
      expect(state.currentIndex).toBe(2); // index shifts forward because an item after it moved before it
      expect(state.currentTrack()?.id).toBe(mockSong2.id);
    });

    it("should gracefully handle invalid reorder operations", () => {
      usePlayerStore.getState().playQueue([mockSong1, mockSong2], 0);

      // out of bounds
      usePlayerStore.getState().reorderQueue(-1, 1);
      usePlayerStore.getState().reorderQueue(0, 5);
      // same index
      usePlayerStore.getState().reorderQueue(0, 0);

      const state = usePlayerStore.getState();
      expect(state.queue.length).toBe(2);
      expect(state.queue[0].id).toBe(mockSong1.id);
      expect(state.queue[1].id).toBe(mockSong2.id);
    });
  });

  describe("settings and UI toggles", () => {
    it("should set volume and clamp between 0 and 1", () => {
      usePlayerStore.getState().setVolume(0.5);
      expect(usePlayerStore.getState().volume).toBe(0.5);

      usePlayerStore.getState().setVolume(1.5);
      expect(usePlayerStore.getState().volume).toBe(1); // clamped

      usePlayerStore.getState().setVolume(-0.5);
      expect(usePlayerStore.getState().volume).toBe(0); // clamped
    });

    it("should cycle repeat mode", () => {
      // Ensure we start from default
      usePlayerStore.setState({ repeat: "off" });
      expect(usePlayerStore.getState().repeat).toBe("off");

      usePlayerStore.getState().cycleRepeat();
      expect(usePlayerStore.getState().repeat).toBe("all");

      usePlayerStore.getState().cycleRepeat();
      expect(usePlayerStore.getState().repeat).toBe("one");

      usePlayerStore.getState().cycleRepeat();
      expect(usePlayerStore.getState().repeat).toBe("off");
    });

    it("should toggle shuffle", () => {
      usePlayerStore.getState().playQueue([mockSong1, mockSong2, mockSong3], 0);
      expect(usePlayerStore.getState().shuffle).toBe(false);

      const originalFirstQueueId = usePlayerStore.getState().queue[0].queueId;

      usePlayerStore.getState().toggleShuffle();
      expect(usePlayerStore.getState().shuffle).toBe(true);

      // when turning on shuffle, current index track should be at index 0 (if possible) or remain consistent to shuffleFrom behavior
      // The implementation of toggleShuffle puts head up to currentIndex + 1, so the current track is preserved.
      // But we just verify state is toggled and lengths match.
      expect(usePlayerStore.getState().queue.length).toBe(3);

      usePlayerStore.getState().toggleShuffle();
      expect(usePlayerStore.getState().shuffle).toBe(false);

      // restoring shuffle to false should bring back original queue and find index of current track
      expect(usePlayerStore.getState().queue.length).toBe(3);
      expect(usePlayerStore.getState().queue[0].queueId).toBe(originalFirstQueueId);
    });

    it("should toggle queue panel", () => {
      expect(usePlayerStore.getState().isQueueOpen).toBe(false);

      usePlayerStore.getState().toggleQueuePanel();
      expect(usePlayerStore.getState().isQueueOpen).toBe(true);

      usePlayerStore.getState().toggleQueuePanel();
      expect(usePlayerStore.getState().isQueueOpen).toBe(false);
    });

    it("should toggle now playing view", () => {
      expect(usePlayerStore.getState().isNowPlayingOpen).toBe(false);

      usePlayerStore.getState().toggleNowPlayingView();
      expect(usePlayerStore.getState().isNowPlayingOpen).toBe(true);

      usePlayerStore.getState().toggleNowPlayingView();
      expect(usePlayerStore.getState().isNowPlayingOpen).toBe(false);
    });

    it("should close now playing view", () => {
      usePlayerStore.getState().toggleNowPlayingView(); // open it
      expect(usePlayerStore.getState().isNowPlayingOpen).toBe(true);

      usePlayerStore.getState().closeNowPlayingView();
      expect(usePlayerStore.getState().isNowPlayingOpen).toBe(false);
    });
  });
});
