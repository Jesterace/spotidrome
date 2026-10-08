use tauri::{
  plugin::{Builder, TauriPlugin},
  Manager, Runtime,
};

pub use models::*;

#[cfg(desktop)]
mod desktop;
#[cfg(mobile)]
mod mobile;

mod commands;
mod error;
mod models;

pub use error::{Error, Result};

#[cfg(desktop)]
use desktop::NativePlayer;
#[cfg(mobile)]
use mobile::NativePlayer;

/// Extensions to [`tauri::App`], [`tauri::AppHandle`] and [`tauri::Window`] to access the native-player APIs.
pub trait NativePlayerExt<R: Runtime> {
  fn native_player(&self) -> &NativePlayer<R>;
}

impl<R: Runtime, T: Manager<R>> crate::NativePlayerExt<R> for T {
  fn native_player(&self) -> &NativePlayer<R> {
    self.state::<NativePlayer<R>>().inner()
  }
}

/// Initializes the plugin.
pub fn init<R: Runtime>() -> TauriPlugin<R> {
  Builder::new("native-player")
    .invoke_handler(tauri::generate_handler![
      commands::load,
      commands::configure,
      commands::play,
      commands::pause,
      commands::seek,
      commands::set_volume,
      commands::state,
    ])
    .setup(|app, api| {
      #[cfg(mobile)]
      let native_player = mobile::init(app, api)?;
      #[cfg(desktop)]
      let native_player = desktop::init(app, api)?;
      app.manage(native_player);
      Ok(())
    })
    .build()
}
