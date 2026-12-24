//! Saves songs from Navidrome as files in the app's data folder ("offline"),
//! so they can be played without the server.

use std::fs;
#[cfg(not(target_os = "android"))]
use std::io::Write;
use std::path::{Path, PathBuf};
#[cfg(not(target_os = "android"))]
use std::time::Duration;

use tauri::{AppHandle, Manager};

fn safe_segment(value: &str) -> String {
  value
    .chars()
    .filter(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'))
    .collect()
}

fn offline_dir(app: &AppHandle) -> Result<PathBuf, String> {
  Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("offline"))
}

fn track_path(directory: &Path, track_id: &str, extension: &str) -> Result<PathBuf, String> {
  let id = safe_segment(track_id);
  if id.is_empty() {
    return Err("invalid track id".into());
  }
  let extension = safe_segment(extension);
  let extension = if extension.is_empty() { "audio" } else { &extension };
  Ok(directory.join(format!("{id}.{extension}")))
}

/// Downloads into a ".part" file first, so a file under its final name is
/// always complete. (Android downloads through its native plugin instead.)
#[cfg(not(target_os = "android"))]
async fn download_to(url: &str, destination: &Path) -> Result<(), String> {
  let directory = destination.parent().ok_or("invalid download path")?;
  fs::create_dir_all(directory).map_err(|e| e.to_string())?;
  let mut partial = destination.as_os_str().to_owned();
  partial.push(".part");
  let partial = PathBuf::from(partial);

  let result = async {
    fetch(url, &partial).await?;
    fs::rename(&partial, destination).map_err(|e| e.to_string())
  }
  .await;
  if result.is_err() {
    let _ = fs::remove_file(&partial);
  }
  result
}

#[cfg(not(target_os = "android"))]
async fn fetch(url: &str, partial: &Path) -> Result<(), String> {
  // Errors must not carry the address: it contains the login token.
  let describe = |e: reqwest::Error| e.without_url().to_string();
  let client = reqwest::Client::builder()
    .connect_timeout(Duration::from_secs(15))
    .read_timeout(Duration::from_secs(60))
    .build()
    .map_err(describe)?;
  let mut response = client.get(url).send().await.map_err(describe)?;
  if !response.status().is_success() {
    return Err(format!("Navidrome returned HTTP {}", response.status()));
  }
  // Subsonic reports errors as a JSON/XML document with HTTP status 200.
  let content_type = response
    .headers()
    .get(reqwest::header::CONTENT_TYPE)
    .and_then(|value| value.to_str().ok())
    .unwrap_or_default()
    .split(';')
    .next()
    .unwrap_or_default()
    .trim()
    .to_ascii_lowercase();
  if content_type.contains("json") || content_type.contains("xml") || content_type.starts_with("text/") {
    return Err("Navidrome refused the download (is downloading allowed for your user?)".into());
  }
  // A smaller copy was asked for; don't save the original under an MP3 name.
  let expects_mp3 = reqwest::Url::parse(url)
    .is_ok_and(|url| url.query_pairs().any(|(key, value)| key == "format" && value == "mp3"));
  if expects_mp3 && !matches!(content_type.as_str(), "audio/mpeg" | "audio/mp3" | "audio/x-mp3") {
    return Err("Navidrome did not return MP3 audio. Enable MP3 transcoding on the server or choose Original download quality.".into());
  }

  let mut file = fs::File::create(partial).map_err(|e| e.to_string())?;
  let mut size = 0;
  while let Some(chunk) = response.chunk().await.map_err(describe)? {
    size += chunk.len();
    file.write_all(&chunk).map_err(|e| e.to_string())?;
  }
  if size == 0 {
    return Err("Navidrome sent an empty file".into());
  }
  file.sync_all().map_err(|e| e.to_string())
}

/// Deletes a downloaded file; succeeds if it's already gone.
fn remove_from(directory: &Path, path: &Path) -> Result<(), String> {
  if path.file_name().is_none() || path.parent() != Some(directory) {
    return Err("refusing to remove a file outside the downloads folder".into());
  }
  match fs::remove_file(path) {
    Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error.to_string()),
    _ => Ok(()),
  }
}

/// Returns the path of the saved file.
#[tauri::command]
pub async fn offline_download(
  app: AppHandle,
  url: String,
  track_id: String,
  extension: String,
  wifi_only: bool,
) -> Result<String, String> {
  let destination = track_path(&offline_dir(&app)?, &track_id, &extension)?;
  #[cfg(target_os = "android")]
  {
    use tauri_plugin_native_player::{DownloadRequest, NativePlayerExt};
    app
      .native_player()
      .download(DownloadRequest {
        url,
        path: destination.to_string_lossy().into_owned(),
        wifi_only,
      })
      .map(|result| result.path)
      .map_err(|error| error.to_string())
  }
  #[cfg(not(target_os = "android"))]
  {
    let _ = wifi_only;
    download_to(&url, &destination).await?;
    Ok(destination.to_string_lossy().into_owned())
  }
}

#[tauri::command]
pub async fn offline_remove(app: AppHandle, path: String) -> Result<(), String> {
  remove_from(&offline_dir(&app)?, Path::new(&path))
}

/// Size of a finished download; 0 if it's missing, partial or not ours.
fn size_in(directory: &Path, path: &Path) -> Result<u64, String> {
  if path.parent() != Some(directory) || path.extension().is_some_and(|e| e == "part") {
    return Ok(0);
  }
  match fs::symlink_metadata(path) {
    Ok(meta) if meta.is_file() => Ok(meta.len()),
    Ok(_) => Ok(0),
    Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(0),
    Err(error) => Err(error.to_string()),
  }
}

#[tauri::command]
pub async fn offline_file_size(app: AppHandle, path: String) -> Result<u64, String> {
  size_in(&offline_dir(&app)?, Path::new(&path))
}

#[cfg(test)]
mod tests {
  use super::*;
  use std::io::Read;
  use std::net::TcpListener;

  /// Answers a single request with the given raw response.
  fn serve(response: &'static str) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/rest/download.view?t=secret", listener.local_addr().unwrap());
    std::thread::spawn(move || {
      let (mut stream, _) = listener.accept().unwrap();
      let _ = stream.read(&mut [0; 4096]);
      let _ = stream.write_all(response.as_bytes());
    });
    url
  }

  fn download(url: &str, destination: &Path) -> Result<(), String> {
    tauri::async_runtime::block_on(download_to(url, destination))
  }

  fn files_in(directory: &Path) -> usize {
    fs::read_dir(directory).unwrap().count()
  }

  #[test]
  fn saves_the_song() {
    let dir = tempfile::tempdir().unwrap();
    let file = track_path(&dir.path().join("offline"), "id/1", "flac").unwrap();
    assert_eq!(file, dir.path().join("offline/id1.flac"));
    let url = serve("HTTP/1.1 200 OK\r\nContent-Type: audio/flac\r\nContent-Length: 5\r\n\r\nmusic");
    download(&url, &file).unwrap();
    assert_eq!(fs::read(&file).unwrap(), b"music");
    assert_eq!(files_in(file.parent().unwrap()), 1);
  }

  #[test]
  fn failed_downloads_leave_nothing_behind() {
    let responses = [
      "HTTP/1.1 500 Oops\r\nContent-Length: 0\r\n\r\n",
      "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 2\r\n\r\n{}",
      "HTTP/1.1 200 OK\r\nContent-Type: audio/flac\r\nContent-Length: 0\r\n\r\n",
      // Connection drops halfway.
      "HTTP/1.1 200 OK\r\nContent-Type: audio/flac\r\nContent-Length: 500\r\n\r\nmusic",
    ];
    for response in responses {
      let dir = tempfile::tempdir().unwrap();
      let error = download(&serve(response), &dir.path().join("a.flac")).unwrap_err();
      assert!(!error.contains("secret"), "{error}");
      assert_eq!(files_in(dir.path()), 0, "{response}");
    }
  }

  #[test]
  fn smaller_copies_must_really_be_mp3() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("a.mp3");
    let flac = serve("HTTP/1.1 200 OK\r\nContent-Type: audio/flac\r\nContent-Length: 5\r\n\r\nmusic");
    assert!(download(&format!("{flac}&format=mp3"), &file).is_err());
    assert_eq!(files_in(dir.path()), 0);
    let mp3 = serve("HTTP/1.1 200 OK\r\nContent-Type: audio/mpeg\r\nContent-Length: 5\r\n\r\nmusic");
    download(&format!("{mp3}&format=mp3"), &file).unwrap();
    assert_eq!(size_in(dir.path(), &file).unwrap(), 5);
  }

  #[test]
  fn only_finished_downloads_have_a_size() {
    let dir = tempfile::tempdir().unwrap();
    let partial = dir.path().join("a.flac.part");
    fs::write(&partial, "x").unwrap();
    assert_eq!(size_in(dir.path(), &partial).unwrap(), 0);
    assert_eq!(size_in(dir.path(), &dir.path().join("gone.flac")).unwrap(), 0);
    assert_eq!(size_in(&dir.path().join("offline"), &partial).unwrap(), 0);
  }

  #[test]
  fn only_removes_files_in_the_downloads_folder() {
    let dir = tempfile::tempdir().unwrap();
    let offline = dir.path().join("offline");
    fs::create_dir(&offline).unwrap();
    let (inside, outside) = (offline.join("a.flac"), dir.path().join("b.flac"));
    fs::write(&inside, "x").unwrap();
    fs::write(&outside, "x").unwrap();
    assert!(remove_from(&offline, &outside).is_err());
    assert!(remove_from(&offline, &offline.join("../b.flac")).is_err());
    assert!(outside.exists());
    remove_from(&offline, &inside).unwrap();
    assert!(!inside.exists());
    remove_from(&offline, &inside).unwrap(); // already gone is fine
  }
}
