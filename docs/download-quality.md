# Offline download quality

Settings → Offline audio offers Original, MP3 128 kbps, MP3 192 kbps and MP3 320 kbps. Original remains the default for both new and existing installations. Approximate MP3 sizes are 58, 86 and 144 MB/hour respectively, excluding tags and cover art; server bitrate limits can reduce these values.

Original uses Navidrome's download endpoint and the source suffix. MP3 uses the stream endpoint with an explicit format and maximum bitrate, saving the complete response with an .mp3 suffix. Content-length estimation is disabled because downloads must not mistake an estimated size for a complete file. The server must support MP3 transcoding. Server originals and normal playback requests are unchanged.

Existing saved tracks are skipped. Remove an existing download, then download it again to change its quality. The Downloads list displays the requested quality; older records without quality metadata are treated as Original. Each transfer snapshots the selected quality when it starts. Wi-Fi-only rules still apply, and native Android requests remain bound to the chosen Wi-Fi network.

MP3 responses must declare an MP3 content type; an incompatible server response fails visibly rather than silently saving an original FLAC under an MP3 filename. JSON/XML/HTML error responses are also rejected. Failed transfers are not marked downloaded. This validates response headers, not the actual encoded bitrate.

Validation completed: frontend build/lint, download-profile regression tests (all bitrate options, original FLAC and invalid/legacy settings), existing Android permissions regression check, and Rust host compilation. Android response-validation tests were added, but execution and APK packaging are blocked by this session's permissions. The rebuild script runs the native tests and lint before packaging.

Device/server checks:

1. Choose MP3 192 kbps and download a previously unsaved FLAC track. Confirm playback and a smaller actual file size.
2. Play the saved track in airplane mode, including seeking near its end; repeat for an album and playlist.
3. Choose Original and download another FLAC. Confirm it remains lossless/original-sized.
4. Change quality with an existing downloaded track; confirm its file is retained until manually removed.
5. Disable server MP3 transcoding or return an error response; confirm a visible failed download, no completed row, and successful Retry after restoring the server.
6. Verify Wi-Fi loss still stops a Wi-Fi-only transfer without cellular fallback.

Protocol reference: https://opensubsonic.netlify.app/docs/endpoints/stream/
