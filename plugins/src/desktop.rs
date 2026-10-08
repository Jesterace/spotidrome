use serde::de::DeserializeOwned;
use tauri::{plugin::PluginApi, AppHandle, Runtime};

use crate::models::*;

pub fn init<R: Runtime, C: DeserializeOwned>(
  app: &AppHandle<R>,
  _api: PluginApi<R, C>,
) -> crate::Result<NativePlayer<R>> {
  Ok(NativePlayer(app.clone()))
}

/// Access to the native-player APIs.
pub struct NativePlayer<R: Runtime>(AppHandle<R>);

impl<R: Runtime> NativePlayer<R> {
  pub fn configure(&self, _payload: ConfigureRequest) -> crate::Result<()> { Ok(()) }
  pub fn load(&self, _payload: LoadRequest) -> crate::Result<()> { Ok(()) }
  pub fn play(&self) -> crate::Result<()> { Ok(()) }
  pub fn pause(&self) -> crate::Result<()> { Ok(()) }
  pub fn seek(&self, _payload: SeekRequest) -> crate::Result<()> { Ok(()) }
  pub fn set_volume(&self, _payload: VolumeRequest) -> crate::Result<()> { Ok(()) }
  pub fn state(&self) -> crate::Result<PlayerState> { Ok(PlayerState::default()) }
}
