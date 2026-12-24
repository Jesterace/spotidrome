use tauri::Manager;

mod audio;
#[cfg(desktop)]
mod media;
mod offline;
#[cfg(desktop)]
mod secrets;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let builder = tauri::Builder::default();
  // Must be registered first: a second launch hands off to the running app
  // (bringing its window forward) and exits before starting its own mpv.
  #[cfg(desktop)]
  let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
      if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        // KDE Plasma on Wayland usually refuses to raise a window without an
        // activation token, so also ask for attention: the taskbar entry
        // lights up and one click brings SpotiDrome forward.
        let _ = window.request_user_attention(Some(tauri::UserAttentionType::Informational));
      }
  }));
  builder
    .plugin(tauri_plugin_http::init())
    .plugin(tauri_plugin_native_player::init())
    .plugin(tauri_plugin_opener::init())
    .invoke_handler(tauri::generate_handler![
      audio::audio_play,
      audio::audio_set_next,
      audio::audio_pause,
      audio::audio_resume,
      audio::audio_stop,
      audio::audio_set_volume,
      audio::audio_seek,
      offline::offline_download,
      offline::offline_remove,
      offline::offline_file_size,
      audio::audio_set_equalizer,
      audio::audio_set_replaygain,
      #[cfg(desktop)]
      secrets::secret_get,
      #[cfg(desktop)]
      secrets::secret_set,
      #[cfg(desktop)]
      secrets::secret_delete,
      #[cfg(desktop)]
      media::media_set_track,
      #[cfg(desktop)]
      media::media_set_playback,
      #[cfg(desktop)]
      media::media_clear,
    ])
    .setup(|app| {
      #[cfg(desktop)]
      {
        app.manage(audio::init(app.handle().clone()));
        app.manage(media::init(app.handle().clone()));
      }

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
