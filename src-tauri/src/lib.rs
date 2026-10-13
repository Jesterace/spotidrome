use tauri::Manager;

mod audio;
mod offline;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_http::init())
    .plugin(tauri_plugin_native_player::init())
    .invoke_handler(tauri::generate_handler![
      audio::audio_play,
      audio::audio_pause,
      audio::audio_resume,
      audio::audio_stop,
      audio::audio_set_volume,
      audio::audio_seek,
      offline::offline_download,
      offline::offline_remove,
      offline::offline_file_size,
    ])
    .setup(|app| {
      #[cfg(desktop)]
      app.manage(audio::init(app.handle().clone()));

      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }

      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
