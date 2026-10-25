import { beforeEach, vi } from "vitest";

/** In-memory localStorage; Node has none (or a file-backed one). */
class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, String(value));
  }
}

const g = globalThis as unknown as Record<string, unknown>;
const storage = new MemoryStorage();
Object.defineProperty(globalThis, "localStorage", {
  value: storage,
  configurable: true,
  writable: true,
});

// The app reads `window` for Tauri detection and listens for pagehide /
// beforeunload; tests can fire those via fireWindowEvent() in helpers.ts.
const listeners = new Map<string, Set<() => void>>();
g.__windowListeners = listeners;
g.window = globalThis;
g.addEventListener = (name: string, fn: () => void) => {
  if (!listeners.has(name)) listeners.set(name, new Set());
  listeners.get(name)!.add(fn);
};
g.removeEventListener = (name: string, fn: () => void) => {
  listeners.get(name)?.delete(fn);
};

beforeEach(() => {
  storage.clear();
  listeners.clear();
  delete g.__TAURI_INTERNALS__;
  // Every test gets fresh store modules (they read saved state at import).
  vi.resetModules();
});
