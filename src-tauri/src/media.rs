//! Desktop integration: MPRIS media controls (keyboard media keys, Plasma's
//! media widget) and track-change notifications with cover art.
//!
//! Everything runs on one dedicated thread fed by a channel, like audio.rs.
//! Cover art is downloaded to the cache dir so both MPRIS and notifications
//! can point at a local file.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use serde::Deserialize;
use serde_json::json;
use souvlaki::{
  MediaControlEvent, MediaControls, MediaMetadata, MediaPlayback, MediaPosition, PlatformConfig,
  SeekDirection,
};
use tauri::{AppHandle, Emitter, Manager, State};

const NOTIFICATION_MS: u32 = 5000;
const SEEK_STEP_SECS: f64 = 5.0;

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct TrackInfo {
  title: String,
  artist: Option<String>,
  album: Option<String>,
  duration: Option<f64>,
  cover_url: Option<String>,
  cover_key: Option<String>,
}

enum MediaCommand {
  Track { seq: u64, info: TrackInfo, cover: Option<PathBuf>, notify: bool },
  Playback { playing: bool, position: f64 },
  Clear,
}

pub struct MediaState {
  sender: mpsc::Sender<MediaCommand>,
  /// Orders track updates so a slow cover download can't overwrite a newer track.
  seq: AtomicU64,
}

pub fn init(app: AppHandle) -> MediaState {
  let (sender, receiver) = mpsc::channel();
  thread::spawn(move || media_thread(app, receiver));
  MediaState { sender, seq: AtomicU64::new(0) }
}

fn start_controls(app: &AppHandle) -> Option<MediaControls> {
  let config = PlatformConfig {
    dbus_name: "spotidrome",
    display_name: "SpotiDrome",
    hwnd: None,
  };
  let mut controls = match MediaControls::new(config) {
    Ok(controls) => controls,
    Err(error) => {
      eprintln!("[media] MPRIS unavailable: {error:?}");
      return None;
    }
  };
  let event_app = app.clone();
  if let Err(error) = controls.attach(move |event| handle_event(&event_app, event)) {
    eprintln!("[media] could not attach MPRIS handler: {error:?}");
    return None;
  }
  Some(controls)
}

fn signed(direction: SeekDirection, seconds: f64) -> f64 {
  match direction {
    SeekDirection::Forward => seconds,
    SeekDirection::Backward => -seconds,
  }
}

/// Forwards media-key / widget actions to the frontend, which owns playback.
fn handle_event(app: &AppHandle, event: MediaControlEvent) {
  let payload = match event {
    MediaControlEvent::Play => json!({ "action": "play" }),
    MediaControlEvent::Pause | MediaControlEvent::Stop => json!({ "action": "pause" }),
    MediaControlEvent::Toggle => json!({ "action": "toggle" }),
    MediaControlEvent::Next => json!({ "action": "next" }),
    MediaControlEvent::Previous => json!({ "action": "previous" }),
    MediaControlEvent::Seek(direction) => {
      json!({ "action": "seekBy", "seconds": signed(direction, SEEK_STEP_SECS) })
    }
    MediaControlEvent::SeekBy(direction, amount) => {
      json!({ "action": "seekBy", "seconds": signed(direction, amount.as_secs_f64()) })
    }
    MediaControlEvent::SetPosition(MediaPosition(position)) => {
      json!({ "action": "seekTo", "seconds": position.as_secs_f64() })
    }
    MediaControlEvent::Raise => {
      if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
      }
      return;
    }
    _ => return,
  };
  let _ = app.emit("media://control", payload);
}

fn safe_secs(value: f64) -> Duration {
  if value.is_finite() && value > 0.0 {
    Duration::from_secs_f64(value)
  } else {
    Duration::ZERO
  }
}

fn media_thread(app: AppHandle, receiver: mpsc::Receiver<MediaCommand>) {
  let mut controls = start_controls(&app);
  let mut latest_seq = 0u64;
  let mut notification_id: Option<u32> = None;

  while let Ok(command) = receiver.recv() {
    match command {
      MediaCommand::Track { seq, info, cover, notify } => {
        if seq < latest_seq {
          continue; // an older track whose cover finished downloading late
        }
        latest_seq = seq;
        if let Some(path) = &cover {
          prune_covers(path);
        }
        let cover_uri = cover.as_ref().map(|p| format!("file://{}", p.display()));
        if let Some(controls) = controls.as_mut() {
          let _ = controls.set_metadata(MediaMetadata {
            title: Some(&info.title),
            artist: info.artist.as_deref(),
            album: info.album.as_deref(),
            cover_url: cover_uri.as_deref(),
            duration: info
              .duration
              .filter(|d| d.is_finite() && *d > 0.0)
              .map(Duration::from_secs_f64),
            ..Default::default()
          });
        }
        if notify {
          notification_id = show_notification(&info, cover.as_deref(), notification_id);
        }
      }
      MediaCommand::Playback { playing, position } => {
        if let Some(controls) = controls.as_mut() {
          let progress = Some(MediaPosition(safe_secs(position)));
          let _ = controls.set_playback(if playing {
            MediaPlayback::Playing { progress }
          } else {
            MediaPlayback::Paused { progress }
          });
        }
      }
      MediaCommand::Clear => {
        if let Some(controls) = controls.as_mut() {
          let _ = controls.set_playback(MediaPlayback::Stopped);
          let _ = controls.set_metadata(MediaMetadata::default());
        }
      }
    }
  }
}

fn escape_markup(text: &str) -> String {
  text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

/// Shows (or replaces) the "now playing" notification; returns its id.
fn show_notification(info: &TrackInfo, cover: Option<&Path>, replace_id: Option<u32>) -> Option<u32> {
  let mut body = info.artist.clone().unwrap_or_default();
  if let Some(album) = info.album.as_deref().filter(|a| !a.is_empty()) {
    if !body.is_empty() {
      body.push_str(" — ");
    }
    body.push_str(album);
  }

  let mut notification = notify_rust::Notification::new();
  notification
    .appname("SpotiDrome")
    .summary(&info.title)
    .body(&escape_markup(&body))
    .timeout(notify_rust::Timeout::Milliseconds(NOTIFICATION_MS))
    .hint(notify_rust::Hint::DesktopEntry("spotidrome".into()));
  match cover {
    Some(path) => {
      let path = path.to_string_lossy().into_owned();
      notification.icon(&path);
      notification.hint(notify_rust::Hint::ImagePath(path));
    }
    None => {
      notification.icon("audio-x-generic");
    }
  }
  if let Some(id) = replace_id {
    notification.id(id);
  }
  match notification.show() {
    Ok(handle) => Some(handle.id()),
    Err(error) => {
      eprintln!("[media] notification failed: {error}");
      replace_id
    }
  }
}

/// Deletes every cached cover except the one now in use.
fn prune_covers(keep: &Path) {
  let Some(dir) = keep.parent() else { return };
  if let Ok(entries) = std::fs::read_dir(dir) {
    for entry in entries.flatten() {
      let path = entry.path();
      if path != keep {
        let _ = std::fs::remove_file(path);
      }
    }
  }
}

async fn download_cover(app: &AppHandle, url: &str, key: Option<&str>) -> Result<PathBuf, String> {
  let response = reqwest::get(url).await.map_err(|e| e.to_string())?;
  if !response.status().is_success() {
    return Err(format!("HTTP {}", response.status()));
  }
  let bytes = response.bytes().await.map_err(|e| e.to_string())?;

  let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("covers");
  std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
  let name: String = key
    .unwrap_or("current")
    .chars()
    .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
    .take(64)
    .collect();
  let name = if name.is_empty() { "current".to_string() } else { name };
  let ext = if bytes.starts_with(b"\x89PNG") { "png" } else { "jpg" };
  let path = dir.join(format!("{name}.{ext}"));
  std::fs::write(&path, &bytes).map_err(|e| e.to_string())?;
  Ok(path)
}

/// New track: update MPRIS metadata and optionally show a notification.
#[tauri::command]
pub fn media_set_track(app: AppHandle, state: State<MediaState>, track: TrackInfo, notify: bool) {
  let seq = state.seq.fetch_add(1, Ordering::SeqCst) + 1;
  let sender = state.sender.clone();
  tauri::async_runtime::spawn(async move {
    let cover = match track.cover_url.as_deref() {
      Some(url) => download_cover(&app, url, track.cover_key.as_deref())
        .await
        .map_err(|e| eprintln!("[media] cover download failed: {e}"))
        .ok(),
      None => None,
    };
    let _ = sender.send(MediaCommand::Track { seq, info: track, cover, notify });
  });
}

#[tauri::command]
pub fn media_set_playback(state: State<MediaState>, playing: bool, position: f64) {
  let _ = state.sender.send(MediaCommand::Playback { playing, position });
}

#[tauri::command]
pub fn media_clear(state: State<MediaState>) {
  let _ = state.sender.send(MediaCommand::Clear);
}
