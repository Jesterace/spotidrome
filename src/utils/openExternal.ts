import { isTauriApp } from "./platformFetch";

/**
 * Opens a web link in the system browser. Inside the desktop app a normal
 * link would navigate the app's own window away, so it goes through Tauri's
 * opener plugin instead (no npm package needed; this is its raw command).
 */
export function openExternal(url: string) {
  if (!/^https?:\/\//i.test(url)) return;
  if (isTauriApp()) {
    import("@tauri-apps/api/core")
      .then(({ invoke }) => invoke("plugin:opener|open_url", { url }))
      .catch((err) => console.error("Could not open link:", err));
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}
