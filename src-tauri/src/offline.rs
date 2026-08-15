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
) -> Result<String, String> {
  let destination = track_path(&app, &track_id, &extension)?;
  let parent = destination.parent().ok_or("invalid download path")?;
  tokio::fs::create_dir_all(parent)
    .await
    .map_err(|error| error.to_string())?;

  let partial = destination.with_extension(format!("{}.part", extension));
  let response = reqwest::get(url).await.map_err(|error| error.to_string())?;
  if !response.status().is_success() {
    return Err(format!("Navidrome returned HTTP {}", response.status()));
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

#[tauri::command]
pub async fn offline_remove(app: AppHandle, path: String) -> Result<(), String> {
  let path = Path::new(&path);
  let offline_root = app
    .path()
    .app_data_dir()
    .map_err(|error| error.to_string())?
    .join("offline");
  if path.file_name().is_none() || !path.starts_with(&offline_root) {
    return Err("refusing to remove a path outside offline storage".into());
  }
  match tokio::fs::remove_file(path).await {
    Ok(()) => Ok(()),
    Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
    Err(error) => Err(error.to_string()),
  }
}
