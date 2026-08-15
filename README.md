# SpotiDrome

A self-contained, Spotify-styled web client for [Navidrome](https://www.navidrome.org/),
built with React + Vite + TypeScript + Tailwind + Zustand. It talks directly to
Navidrome's Subsonic API from the browser — there is no backend of its own.

Built for personal/homelab use.

## Features

- First-run login screen (server URL, username, password) with a "Test connection" check
- Home page with horizontally-scrolling rows: Recently Played, Recently Added, Most Played, Random
- Live, debounced search across songs / albums / artists
- Album and artist views with full track tables, play/shuffle, and starring
- Your Library: starred songs, starred albums, and playlists
- Playlist create/rename/delete, add/remove tracks
- Persistent bottom player bar: play/pause, prev/next, seek, shuffle, repeat
  (off/all/one), volume, and a queue panel with click-to-jump and drag-to-reorder
- Scrobbles plays back to Navidrome so play counts stay accurate
- Keyboard shortcuts: Space = play/pause, Left/Right = seek, Up/Down = volume
  (disabled while typing in a text field)
- Android-ready Tauri shell with phone navigation and per-track offline downloads

## Stack

- React 19 + Vite + TypeScript
- Tailwind CSS v4
- Zustand for global state (auth/config, player, library, playlists)
- `js-md5` for Subsonic auth token generation (the Subsonic API requires MD5,
  which the browser's native SubtleCrypto does not support)
- A persistent `mpv` process for Tauri desktop playback; browser builds fall
  back to a single HTML5 `<audio>` element

## Getting started

### 1. Install dependencies

The desktop app requires `mpv` on `PATH` (the web build does not).

```bash
npm install
```

### 2. Point the dev proxy at your Navidrome server

`npm run dev` proxies all `/rest/*` requests through Vite to your real Navidrome
instance, which avoids CORS entirely while developing. Tell it where your server
lives by creating a `.env.local` file:

```bash
# .env.local
NAVIDROME_PROXY_TARGET=http://192.168.1.50:4533
```

(`.env.local` is git-ignored. If you don't set this, it falls back to
`http://localhost:4533`.)

### 3. Run the dev server

```bash
npm run dev
```

Open the printed local URL, then log in with:

- **Server URL** — your Navidrome server's address (e.g. `http://192.168.1.50:4533`
  or `https://music.example.com`). In dev this is only used for display/validation;
  actual requests go through the Vite proxy above.
- **Username** / **Password** — your Navidrome credentials.

Hit "Test connection" to verify before logging in.

### 4. Build for production

```bash
npm run build
```

Output goes to `dist/`. This is a static SPA — serve it with any static file
server or reverse proxy.

### Android development

The Android shell reuses the React UI and stores downloaded originals in the
app's private data directory. Install the Android Studio SDK/NDK and Rust Android
targets, then initialize and run the Tauri project:

```bash
npm run tauri android init
npm run tauri android dev
```

Android playback runs through Media3, including background playback and
lock-screen controls. If the active Bluetooth output disconnects during music,
Spotidrome pauses and arms a one-time resume for the next Bluetooth output that
connects. A manual pause clears that pending resume.

## Production deployment

In production there is no Vite dev proxy, so the app talks to `serverUrl`
(the address you entered on the login screen) directly. The recommended setup
is to serve the built `dist/` files **and** forward `/rest/*` to Navidrome from
the same public origin/reverse proxy (e.g. Caddy or nginx) — that way `serverUrl`
equals the app's own origin and every request is same-origin, so CORS never
comes up. If Navidrome and this app must live on different origins in
production, Navidrome needs CORS enabled for this app's origin instead.

Example Caddy snippet for a same-origin setup:

```
music.example.com {
    handle /rest/* {
        reverse_proxy navidrome:4533
    }
    handle {
        root * /var/www/spotidrome/dist
        try_files {path} /index.html
        file_server
    }
}
```

## Notes / limitations

- Credentials (server URL, username, password) are stored in **plaintext** in
  the browser's `localStorage`. That's an intentional tradeoff for a
  single-user homelab tool — don't use this on a shared or public machine.
- No admin features, transcoding config, playlist-wide downloads, or
  multi-user management — this is a personal-use SPA only.

## Project structure

```
src/
  api/subsonic.ts        Typed Subsonic API client (auth, all endpoints used by the app)
  types/subsonic.ts       Subsonic response types
  store/                  Zustand stores: auth, player, library (starred), playlists
  hooks/                  useCredentials, useDebouncedValue, useKeyboardShortcuts
  components/             Sidebar, PlayerBar, AudioEngine, QueuePanel, TrackList, AlbumCard, ...
  pages/                  Home, Search, AlbumView, ArtistView, Library, PlaylistView, LoginScreen
```
