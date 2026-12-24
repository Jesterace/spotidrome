// In the packaged Tauri desktop build, requests are routed through the
// Rust-side HTTP client (@tauri-apps/plugin-http) instead of the webview's
// fetch, so calls to the user's Navidrome server work regardless of whether
// Navidrome sends CORS headers. That client needs absolute URLs, which only
// happens in a production build (see basePath() in subsonic.ts) — so we only
// switch to it outside of Vite dev mode. `tauri dev` itself still loads the
// Vite dev server over plain HTTP, where relative paths + the dev proxy +
// native fetch behave exactly like a regular browser.

let cachedFetch: typeof fetch | null = null;
let cachedFetchPromise: Promise<typeof fetch> | null = null;

function shouldUseTauriHttpClient(): boolean {
  return (
    !import.meta.env.DEV &&
    typeof window !== "undefined" &&
    "__TAURI_INTERNALS__" in window
  );
}

/** True whenever running inside the Tauri shell, in dev or production. */
export function isTauriApp(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function isAndroidTauriApp(): boolean {
  return isTauriApp() && typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
}

/** The Linux desktop app: mpv playback, OS keyring, media keys, Lidarr. */
export function isDesktopTauriApp(): boolean {
  return isTauriApp() && !isAndroidTauriApp();
}

export function getPlatformFetch(): Promise<typeof fetch> {
  if (cachedFetch) return Promise.resolve(cachedFetch);
  if (cachedFetchPromise) return cachedFetchPromise;

  cachedFetchPromise = (async () => {
    if (shouldUseTauriHttpClient()) {
      const { fetch: tauriFetch } = await import("@tauri-apps/plugin-http");
      cachedFetch = tauriFetch as unknown as typeof fetch;
    } else {
      cachedFetch = window.fetch.bind(window);
    }
    return cachedFetch;
  })();

  return cachedFetchPromise;
}
