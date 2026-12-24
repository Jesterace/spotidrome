# SpotiDrome

A Spotify-style desktop music player for [Navidrome](https://www.navidrome.org/),
built with Tauri 2 (Rust) + React + TypeScript. It talks to Navidrome's
Subsonic API and plays audio through a persistent [mpv](https://mpv.io/) process.

Built for personal/homelab use on Linux (developed on EndeavourOS / KDE Plasma).

## Features

- **Browsing:** Home rows (Recently Played, Recently Added, Most Played, Random),
  Artists with A–Z jump bar, Albums with sorting, album/artist pages, Favorites,
  Your Library, live search across songs/albums/artists
- **Artist info:** Last.fm biography (with "Read more" opening in your
  browser) and similar artists from your library on each artist page
- **Lidarr integration:** artist pages list similar artists you don't have;
  "Add to Lidarr" adds them for new releases only (nothing is downloaded until
  you pick albums in Lidarr). Set up in Settings › Lidarr; the API key is kept
  in the keyring
- **Playback:** play/pause, prev/next, seek, shuffle, repeat (off/all/one),
  volume, queue panel with click-to-jump and drag-to-reorder, full-screen
  Now Playing view
- **Gapless playback:** the next song is loaded ahead of time, so albums play
  through without a pause between songs
- **Downloads:** save songs, albums or playlists to this computer and play them
  without the server (from the Downloads page); they're used automatically
  wherever the song is played
- **10-band equalizer** (31 Hz–16 kHz, ±12 dB) with presets, applied as an mpv
  audio filter with automatic pre-gain so boosts don't clip
- **Volume levelling:** ReplayGain per song or per album (from the files'
  tags; untagged files play unchanged)
- **Lyrics:** synced and plain lyrics from Navidrome, with an LRCLIB fallback;
  active-line tracking and click-to-seek on timed lines
- **Scrobbling:** "now playing" when a track starts; a play is counted after half
  the track (or 4 minutes) has actually been heard
- **Playlists:** create, delete, add/remove tracks; sidebar list can be
  collapsed
- **Keyboard shortcuts:** Space = play/pause, Left/Right = seek 5 s,
  Up/Down = volume (ignored while typing in a text field)
- **Desktop integration:** keyboard media keys and Plasma's media widget
  (MPRIS), plus a track-change notification with cover art (Off / in the
  background / always, set in Settings)
- **Picks up where you left off:** the queue, position, shuffle/repeat and
  volume are restored on launch (paused, ready to resume)
- **Single instance:** launching it again highlights the running window instead
  of starting a second copy
- **Desktop login:** the password is stored in the system keyring (KWallet /
  GNOME Keyring), never in plain text
- **Version info:** Settings › About shows the version and build time
- **Android:** phone navigation, offline downloads, background playback and Bluetooth controls

## Requirements

- Linux with a Secret Service keyring (KWallet on KDE, GNOME Keyring on GNOME)
- `mpv` on `PATH` (audio output tries PipeWire, then PulseAudio, then ALSA)
- For building: Node.js + npm, Rust (stable), and Tauri's Linux build
  dependencies (`webkit2gtk-4.1`, etc. — see the
  [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/))

## Build and install

```bash
npm install
npm run desktop:build -- --no-bundle
cp src-tauri/target/release/spotidrome ~/.local/bin/spotidrome
```

`--no-bundle` builds just the app binary. Drop it to also produce `.deb` /
`.rpm` / AppImage packages (the AppImage step currently fails at `linuxdeploy`).

A menu entry pointing at `~/.local/bin/spotidrome` goes in
`~/.local/share/applications/spotidrome.desktop`. Close SpotiDrome before
copying a new build over the old one ("Text file busy" otherwise).

On first launch, enter your Navidrome address, username and password. An
address typed without `http://`/`https://` gets `https://`, except local
addresses (IPs, `localhost`, single-word hosts, `.local`/`.lan`/`.home`), which
get `http://`.

## Versioning

`package.json` is the single source of the version; the Tauri build reads it
from there and `src-tauri/Cargo.toml` is kept in step. Bump the last number for
fixes (0.5.0 → 0.5.1) and the middle number for new features (0.5.x → 0.6.0).

## Development

```bash
# .env.local — where the dev server proxies /rest/* to
NAVIDROME_PROXY_TARGET=http://192.168.1.50:4533

npm run desktop:dev   # desktop app with hot reload
npm run dev           # browser-only, http://localhost:5199
npm run lint          # oxlint
npm run build         # type-check (strict) + production web build
npm test              # unit tests (Vitest and Node)
npm run test:rust     # Rust unit tests (equalizer filter)
```

Tests live next to the code in `__tests__` folders and run in plain Node; the
Tauri bridge (keyring, mpv, desktop integration) is mocked. They cover the
player queue/shuffle/repeat logic, resuming between launches, scrobbling
rules, password storage, media keys and notifications, lyrics parsing and
server-address handling.

In dev, requests go through Vite's proxy, which avoids CORS. In the browser
build there is no mpv (it falls back to an HTML5 `<audio>` element, without the
equalizer) and no keyring, so the password is never saved — you log in each
session.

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

### Serving the browser build (optional)

`npm run build` outputs a static SPA in `dist/`. Serve it from the same origin
as Navidrome so `/rest/*` is same-origin, e.g. with Caddy:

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

## Security notes

- On desktop, only the server URL and username are stored in local storage. The
  password lives in the OS keyring. Older versions that stored it in plain
  text are migrated automatically on first launch.
- Android stores the login in plain text in the app's private WebView storage
  to allow launches while offline.
- The Subsonic API puts an MD5 login token (derived from the password, not
  reversible to it) in every request URL, so use `https://` for anything
  reachable from outside your home network.

## Limitations

- No admin features, transcoding settings or multi-user management.
- The Flatpak (`flatpak/org.spotidrome.app.yml`) builds everything from source
  on the GNOME 51 runtime, with an audio-only mpv bundled. GNOME 51 is the last
  runtime with webkit2gtk-4.1 (supported until about September 2027). It
  downloads npm/cargo packages during the build, so it's for local builds, not
  Flathub as-is. Build it from the `flatpak/` folder with:
  `flatpak-builder --user --install --install-deps-from=flathub --force-clean build-dir org.spotidrome.app.yml`

## Project structure

```
src/
  api/          subsonic.ts (Subsonic client), lrclib.ts (lyrics fallback + LRC parser)
  store/        Zustand stores: auth, player, library, playlists, equalizer, settings, theme, toasts
  hooks/        useScrobbler, useMediaControls, useKeyboardShortcuts, useCredentials, useDebouncedValue
  components/   AppShell, Sidebar, PlayerBar, AudioEngine, QueuePanel, EqualizerPanel,
                NowPlayingView, LyricsPanel, TrackList, Toasts, ...
  pages/        Home, Search, Artists, Albums, AlbumView, ArtistView, Favorites,
                Library, PlaylistView, Settings, LoginScreen
  utils/        platformFetch (Tauri HTTP client), secretStore (keyring), formatting, sorting
src-tauri/src/
  audio.rs      mpv process + JSON IPC (playback, seeking, volume, equalizer)
  secrets.rs    keyring access (password storage)
  media.rs      MPRIS media controls + track-change notifications
  lib.rs        Tauri setup, single-instance plugin, command registration
```
