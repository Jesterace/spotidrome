import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  // Where your real Navidrome server lives, only used by the dev proxy.
  // Set NAVIDROME_PROXY_TARGET in a .env.local file, e.g.:
  //   NAVIDROME_PROXY_TARGET=http://192.168.1.50:4533
  const target = env.NAVIDROME_PROXY_TARGET || "http://localhost:4533";

  // package.json is the single source of the app version (the Tauri build
  // reads it too). The build time is shown in Settings > About so you can
  // tell at a glance whether you're running the latest build.
  const pkg = JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf8")) as {
    version: string;
  };

  return {
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    },
    plugins: [react(), tailwindcss()],
    server: {
      port: 5199,
      strictPort: true,
      watch: {
        // Flatpak's generated filesystem contains circular system symlinks
        // (for example under var/run/udev). Never let Vite/Chokidar descend
        // into build output when watching the project root.
        ignored: [
          "**/flatpak/build-dir",
          "**/flatpak/build-dir/**",
          "**/flatpak/.flatpak-builder",
          "**/flatpak/.flatpak-builder/**",
          "**/src-tauri/target",
          "**/src-tauri/target/**",
        ],
      },
      proxy: {
        "/rest": {
          target,
          changeOrigin: true,
        },
      },
    },
  };
});
