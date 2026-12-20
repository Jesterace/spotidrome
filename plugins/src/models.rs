use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackRequest {
  pub id: String,
  pub url: String,
  pub title: String,
  pub artist: String,
  pub album: String,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadRequest {
  pub tracks: Vec<TrackRequest>,
  pub start_index: usize,
  pub position_seconds: f64,
  pub play_when_ready: bool,
  pub repeat: String,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigureRequest { pub bluetooth_auto_resume: bool }

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadRequest { pub url: String, pub path: String, pub wifi_only: bool }

#[derive(Debug, Deserialize, Serialize)]
pub struct DownloadResponse { pub path: String }

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeekRequest {
  pub seconds: f64,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VolumeRequest {
  pub level: f32,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerState {
  pub position_seconds: f64,
  pub duration_seconds: f64,
  pub is_playing: bool,
  pub ended: bool,
  pub media_id: String,
  pub play_when_ready: bool,
}
