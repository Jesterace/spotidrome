use serde::de::DeserializeOwned;
use tauri::{
  plugin::{PluginApi, PluginHandle},
  AppHandle, Runtime,
};

use crate::models::*;

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_native_player);

// initializes the Kotlin or Swift plugin classes
pub fn init<R: Runtime, C: DeserializeOwned>(
  _app: &AppHandle<R>,
  api: PluginApi<R, C>,
) -> crate::Result<NativePlayer<R>> {
  #[cfg(target_os = "android")]
  let handle = api.register_android_plugin("org.spotidrome.nativeplayer", "NativePlayerPlugin")?;
  #[cfg(target_os = "ios")]
  let handle = api.register_ios_plugin(init_plugin_native_player)?;
  Ok(NativePlayer(handle))
}

/// Access to the native-player APIs.
pub struct NativePlayer<R: Runtime>(PluginHandle<R>);

impl<R: Runtime> NativePlayer<R> {
  pub fn configure(&self, payload: ConfigureRequest) -> crate::Result<()> {
    self.0.run_mobile_plugin("configure", payload).map_err(Into::into)
  }
  pub fn download(&self, payload: DownloadRequest) -> crate::Result<DownloadResponse> {
    self.0.run_mobile_plugin("download", payload).map_err(Into::into)
  }
  pub fn load(&self, payload: LoadRequest) -> crate::Result<()> {
    self.0.run_mobile_plugin("loadTrack", payload).map_err(Into::into)
  }
  pub fn play(&self) -> crate::Result<()> {
    self.0.run_mobile_plugin("play", ()).map_err(Into::into)
  }
  pub fn pause(&self) -> crate::Result<()> {
    self.0.run_mobile_plugin("pause", ()).map_err(Into::into)
  }
  pub fn seek(&self, payload: SeekRequest) -> crate::Result<()> {
    self.0.run_mobile_plugin("seek", payload).map_err(Into::into)
  }
  pub fn set_volume(&self, payload: VolumeRequest) -> crate::Result<()> {
    self.0.run_mobile_plugin("setVolume", payload).map_err(Into::into)
  }
  pub fn state(&self) -> crate::Result<PlayerState> {
    self.0.run_mobile_plugin("state", ()).map_err(Into::into)
  }
}
