use tauri::Manager;

mod audio;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_http::init())
    .invoke_handler(tauri::generate_handler![
      audio::audio_play,
      audio::audio_pause,
      audio::audio_resume,
      audio::audio_stop,
      audio::audio_set_volume,
      audio::audio_seek,
    ])
    .setup(|app| {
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
