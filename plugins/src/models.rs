use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadRequest {
  pub url: String,
  pub title: String,
  pub artist: String,
  pub album: String,
}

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
}
