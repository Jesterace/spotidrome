# Spotidrome Android audit — 8 October 2026

PR: https://github.com/Jesterace/spotidrome/pull/17

Work performed on the machine the user identified as Chaos (system hostname Endeavour), in an isolated checkout of `agent/android-offline-bluetooth-playback`. The original PR commit `59bc92816d484f40b97e01f07b7867ddadff5123` is preserved as the ancestor. Desktop `main` was not checked out or modified.

## Approved goals and results

| Goal | Audit and implementation | Verification still needed |
| --- | --- | --- |
| Download tracks, albums, playlists from Navidrome | Existing actions and persistent song metadata retained. Added duplicate-download protection, visible failure/retry rows, and native Android transfers with partial-file cleanup and atomic publication. | Real Navidrome credentials, file formats, interrupted transfers, low storage, large playlists. |
| Wi-Fi-only option | Added Android setting, on by default. Each new transfer selects unmetered Wi-Fi and binds its connection to that network. It fails without eligible Wi-Fi; it cannot silently switch that connection to cellular. Setting changes apply to subsequent transfers. | Wi-Fi-to-cellular handoff, metered hotspots, VPN routing. Failed transfers require Retry; no automatic waiting queue. |
| Playback without cellular data | Completed local files remain the preferred Media3 source. Downloads retains song metadata for offline launch with saved credentials. Full queue now resides in Media3, replacing JavaScript-timer track advancement. | Airplane-mode cold launch; several downloaded songs with the screen off; seek, repeat, shuffle, and notification next/previous. |
| Optional Bluetooth resume; pause on disconnect; respect manual pause | Added persistent opt-in setting, off by default. Extracted and tested resume policy. Route loss pauses playback, including buffering intent. Manual pause/stop through the app or session controller clears pending resume. Duplicate route/noisy callbacks preserve interruption state. | Car hardware and Android callback ordering; manual pause from app, notification, lock screen, and car controls; phone calls and other audio-focus interruptions. |
| Android background playback and permissions | Media3 service retains the playback foreground-service declarations and automatic media notification. Added explicit receiver export flag, compatible main executor, API 23 minimum, network-state permission, and foreground-start rejection handling that leaves playback paused. Removed unnecessary POST_NOTIFICATIONS declaration for the media-session notification. | Actual merged app manifest, target SDK, permissions, notification controls, Android 12–16 behavior, battery restrictions and force-stop behavior. |
| Spotify-inspired dark interface | Existing dark themes, Home, Search, Downloads, mini-player and Now Playing retained. Library navigation corrected to expose playlists plus album/artist/favorite/download links. Download/menu controls made visible on touch screens and album columns hidden on narrow screens. | Visual and accessibility checks on real phone sizes, gesture navigation insets, long titles and offline cover-art fallbacks. |

## Checks completed

- `npm run build`: passed (existing static/dynamic import bundling warning).
- `npm run lint`: passed.
- `cargo check --locked`: passed for the Linux host; this is not an Android Rust build.
- Android plugin Kotlin compilation: passed using JDK 17, Gradle 8.13, Android Gradle Plugin 8.11.1, Kotlin 2.1.21 and SDK 36.
- `testDebugUnitTest`: passed; six meaningful Bluetooth policy cases (opt-out, interruption, one-shot resume, manual pause, already paused, duplicate callbacks/disabling).
- `lintDebug`: passed with warnings for dependency versions, exported media service and style suggestions. No lint baseline or error suppression was used to hide failures.
- `git diff --check`: passed.

The Android plugin was tested independently against the exact locked Tauri 2.11.5 Android library, copied into ignored `.tauri/tauri-api`. Build setup obtained SDK Platform 36 and Build-Tools 35 using existing accepted licenses. It did not build a complete app APK.

## Remaining implementation and build limits

1. `tauri android init --ci` fails because Chaos has no Android NDK. Set up the NDK and Android Rust target, generate the Android application, then build the complete APK. The Rust-to-Kotlin download path and merged application configuration have not been end-to-end tested.
2. Bluetooth auto-resume applies to an interrupted, live session, including any recognized Bluetooth audio output; it is not restricted to one selected car. No background receiver starts a killed service. Restoration after process death/reboot and Android media-button resumption are not implemented. Android can deny automatic foreground-service restart; the service pauses instead of retrying indefinitely.
3. Downloads run on a native worker thread, not a persistent WorkManager/DownloadService job. Keep the app alive while downloading; process death can interrupt a collection. Failed downloads can be retried, and completed files remain recorded. No download progress percentage, cancellation or automatic Wi-Fi retry queue is implemented.
4. Download metadata/storage still uses the existing single-account track IDs. Switching Navidrome accounts/servers with overlapping track IDs needs account-scoped storage before that workflow is supported safely.
5. Album/playlist downloads remain a collection of saved tracks; offline album/playlist browsing and cover-art caching are not implemented. Use Downloads while offline. Local queue URLs are chosen when the queue is loaded; download a collection before starting the offline queue.
6. The UI syncs native position, queue item and play intent while active. Fully suspended background scrobbling, queue restoration after webview recreation, and device-only failures remain unverified. HTTP-only Navidrome servers also require checking the generated application's Android network-security policy.

## Device acceptance checklist

- Install a debug APK; connect to the actual Navidrome server and download a track, album and playlist over Wi-Fi.
- With Wi-Fi-only enabled, try cellular-only download; it must fail without transferring the track. Start on Wi-Fi, turn Wi-Fi off with cellular enabled, and confirm failure with no cellular continuation. Reconnect and retry.
- Enable airplane mode, relaunch with saved credentials, open Downloads and play several songs. Lock the screen across track boundaries; test next/previous, seeking, shuffle, repeat and notification controls.
- Play through the car, disconnect and confirm immediate pause with no phone-speaker continuation. Reconnect with auto-resume off, then on. Confirm only the enabled interrupted session resumes.
- Repeat after manual pause in each control surface, including a pause while disconnected. Reconnection must not resume.
- Test a phone call, navigation prompts, headphones, Bluetooth flapping, app backgrounding, battery saver, service inactivity, force-stop and reboot. After process death, open the app and start playback manually.
- Check small screens, large text, navigation insets, long song names and download errors; test low disk space and a missing local file.

## Android references

- [MediaSessionService background playback, notification lifecycle and permissions](https://developer.android.com/media/media3/session/background-playback)
- [Audio focus restrictions](https://developer.android.com/media/optimize/audio-focus)
- [Foreground-service background-start restrictions](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start)

These platform rules are why live-session reconnect support is kept separate from any promise of starting playback after the app has been killed.
