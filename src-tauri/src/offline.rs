use std::path::{Path, PathBuf};

use futures_util::StreamExt;
use tauri::{AppHandle, Manager};
use tokio::io::AsyncWriteExt;

fn safe_segment(value: &str) -> String {
  value
    .chars()
    .filter(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'))
    .collect()
}

fn track_path(app: &AppHandle, track_id: &str, extension: &str) -> Result<PathBuf, String> {
  let safe_id = safe_segment(track_id);
  let safe_extension = safe_segment(extension);
  if safe_id.is_empty() {
    return Err("invalid track id".into());
  }

  let directory = app
    .path()
    .app_data_dir()
    .map_err(|error| error.to_string())?
    .join("offline");
  Ok(directory.join(format!(
    "{}.{}",
    safe_id,
    if safe_extension.is_empty() { "audio" } else { &safe_extension },
  )))
}

#[tauri::command]
pub async fn offline_download(
  app: AppHandle,
  url: String,
  track_id: String,
  extension: String,
  wifi_only: bool,
) -> Result<String, String> {
  let destination = track_path(&app, &track_id, &extension)?;
  #[cfg(target_os = "android")]
  {
    use tauri_plugin_native_player::{NativePlayerExt, DownloadRequest};
    return app.native_player().download(DownloadRequest {
      url, path: destination.to_string_lossy().into_owned(), wifi_only,
    }).map(|result| result.path).map_err(|error| error.to_string());
  }
  #[cfg(not(target_os = "android"))]
  let _ = wifi_only;
  #[cfg(not(target_os = "android"))]
  {
  let parent = destination.parent().ok_or("invalid download path")?;
  tokio::fs::create_dir_all(parent)
    .await
    .map_err(|error| error.to_string())?;

  let partial = destination.with_extension("part");
  let expects_mp3 = reqwest::Url::parse(&url).map(|url|
    url.query_pairs().any(|(key, value)| key == "format" && value == "mp3")
  ).unwrap_or(false);
  let response = reqwest::get(url).await.map_err(|error| error.to_string())?;
  if !response.status().is_success() {
    return Err(format!("Navidrome returned HTTP {}", response.status()));
  }

  let content_type = response.headers().get(reqwest::header::CONTENT_TYPE)
    .and_then(|value| value.to_str().ok()).unwrap_or("")
    .split(';').next().unwrap_or("").trim().to_ascii_lowercase();
  if matches!(content_type.as_str(), "application/json" | "application/xml" | "text/xml" | "text/html" | "text/plain") {
    return Err("Navidrome returned an error instead of audio. Check the server and retry.".into());
  }
  if expects_mp3 && !matches!(content_type.as_str(), "audio/mpeg" | "audio/mp3" | "audio/x-mp3") {
    return Err("Navidrome did not return MP3 audio. Enable MP3 transcoding on the server or choose Original download quality.".into());
  }

  let mut file = tokio::fs::File::create(&partial)
    .await
    .map_err(|error| error.to_string())?;
  let mut stream = response.bytes_stream();
  while let Some(chunk) = stream.next().await {
    file
      .write_all(&chunk.map_err(|error| error.to_string())?)
      .await
      .map_err(|error| error.to_string())?;
  }
  file.flush().await.map_err(|error| error.to_string())?;
  drop(file);
  tokio::fs::rename(&partial, &destination)
    .await
    .map_err(|error| error.to_string())?;

  Ok(destination.to_string_lossy().into_owned())
  }
}

#[tauri::command]
pub async fn offline_remove(app: AppHandle, path: String) -> Result<(), String> {
  let path = Path::new(&path);
  let offline_root = app
    .path()
    .app_data_dir()
    .map_err(|error| error.to_string())?
    .join("offline");
  if path.file_name().is_none() || path.parent() != Some(offline_root.as_path()) {
    return Err("refusing to remove a path outside offline storage".into());
  }
  match tokio::fs::remove_file(path).await {
    Ok(()) => Ok(()),
    Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
    Err(error) => Err(error.to_string()),
  }
}

// Only published files in app-private storage are eligible, never partial transfers.
#[tauri::command]
pub async fn offline_file_size(app: AppHandle, path: String) -> Result<u64, String> {
  let path = Path::new(&path);
  let root = app.path().app_data_dir().map_err(|e| e.to_string())?.join("offline");
  if path.parent() != Some(root.as_path()) || path.extension().is_some_and(|e| e == "part") {
    return Ok(0);
  }
  match tokio::fs::symlink_metadata(path).await {
    Ok(meta) if meta.is_file() => Ok(meta.len()),
    Ok(_) => Ok(0),
    Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(0),
    Err(e) => Err(e.to_string()),
  }
}
