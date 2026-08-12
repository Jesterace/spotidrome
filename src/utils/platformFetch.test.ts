import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@tauri-apps/plugin-http', () => ({
  fetch: vi.fn().mockResolvedValue('mocked-tauri-fetch-response'),
}));

describe('platformFetch', () => {
  const originalWindow = window;
  let originalDev = import.meta.env.DEV;

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();

    // Default window mock with a fake fetch that can be bound
    const mockFetch = vi.fn().mockResolvedValue('mocked-window-fetch-response');
    mockFetch.bind = vi.fn().mockReturnValue(mockFetch);

    vi.stubGlobal('window', {
      fetch: mockFetch
    });

    import.meta.env.DEV = false; // default for most tests
  });

  afterEach(() => {
    vi.stubGlobal('window', originalWindow);
    import.meta.env.DEV = originalDev;
  });

  describe('isTauriApp', () => {
    it('returns false when window is undefined', async () => {
      vi.stubGlobal('window', undefined);
      const { isTauriApp } = await import('./platformFetch');
      expect(isTauriApp()).toBe(false);
    });

    it('returns false when __TAURI_INTERNALS__ is not in window', async () => {
      const { isTauriApp } = await import('./platformFetch');
      expect(isTauriApp()).toBe(false);
    });

    it('returns true when __TAURI_INTERNALS__ is in window', async () => {
      (window as any).__TAURI_INTERNALS__ = {};
      const { isTauriApp } = await import('./platformFetch');
      expect(isTauriApp()).toBe(true);
    });
  });

  describe('getPlatformFetch', () => {
    it('uses window.fetch when in DEV mode, even if Tauri internals exist', async () => {
      import.meta.env.DEV = true;

      const mockedFetch = vi.fn().mockResolvedValue('dev-fetch');
      mockedFetch.bind = vi.fn().mockReturnValue(mockedFetch);

      (window as any).__TAURI_INTERNALS__ = {};
      window.fetch = mockedFetch as any;

      const { getPlatformFetch } = await import('./platformFetch');
      const fetchFn = await getPlatformFetch();

      const res = await fetchFn('test' as any);
      expect(res).toBe('dev-fetch');
    });

    it('uses window.fetch when not in DEV mode but NOT in Tauri', async () => {
      import.meta.env.DEV = false;

      const mockedFetch = vi.fn().mockResolvedValue('web-prod-fetch');
      mockedFetch.bind = vi.fn().mockReturnValue(mockedFetch);
      window.fetch = mockedFetch as any;

      const { getPlatformFetch } = await import('./platformFetch');
      const fetchFn = await getPlatformFetch();

      const res = await fetchFn('test' as any);
      expect(res).toBe('web-prod-fetch');
    });

    it('uses Tauri fetch when not in DEV mode AND in Tauri', async () => {
      import.meta.env.DEV = false;
      (window as any).__TAURI_INTERNALS__ = {};

      const { getPlatformFetch } = await import('./platformFetch');
      const fetchFn = await getPlatformFetch();

      const res = await fetchFn('test' as any);
      expect(res).toBe('mocked-tauri-fetch-response');
    });

    it('returns cached fetch function on subsequent calls', async () => {
      import.meta.env.DEV = false;

      const { getPlatformFetch } = await import('./platformFetch');
      const fetchFn1 = await getPlatformFetch();
      const fetchFn2 = await getPlatformFetch();

      expect(fetchFn1).toBe(fetchFn2);
    });

    it('caches the Promise if called concurrently', async () => {
      import.meta.env.DEV = false;

      const { getPlatformFetch } = await import('./platformFetch');

      const [fetchFn1, fetchFn2] = await Promise.all([
        getPlatformFetch(),
        getPlatformFetch()
      ]);

      expect(fetchFn1).toBe(fetchFn2);
    });
  });
});
