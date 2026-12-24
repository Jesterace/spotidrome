use tauri::{AppHandle, command, Runtime};

use crate::models::*;
use crate::Result;
use crate::NativePlayerExt;

#[command]
pub(crate) async fn load<R: Runtime>(app: AppHandle<R>, payload: LoadRequest) -> Result<()> {
  app.native_player().load(payload)
}

#[command]
pub(crate) async fn play<R: Runtime>(app: AppHandle<R>) -> Result<()> {
  app.native_player().play()
}

#[command]
pub(crate) async fn pause<R: Runtime>(app: AppHandle<R>) -> Result<()> {
  app.native_player().pause()
}

#[command]
pub(crate) async fn seek<R: Runtime>(app: AppHandle<R>, payload: SeekRequest) -> Result<()> {
  app.native_player().seek(payload)
}

#[command]
pub(crate) async fn set_volume<R: Runtime>(app: AppHandle<R>, payload: VolumeRequest) -> Result<()> {
  app.native_player().set_volume(payload)
}

#[command]
pub(crate) async fn state<R: Runtime>(app: AppHandle<R>) -> Result<PlayerState> {
  app.native_player().state()
}

#[command]
pub(crate) async fn configure<R: Runtime>(app: AppHandle<R>, payload: ConfigureRequest) -> Result<()> {
  app.native_player().configure(payload)
}
