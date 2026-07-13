use std::sync::Mutex;
use tauri::{
  image::Image,
  menu::{Menu, MenuItem},
  tray::{TrayIconBuilder, TrayIconEvent},
  Manager, State,
};

mod audio;

const TRAY_ICON_BLACK: &[u8] = include_bytes!("../icons/tray-icon-black.png");
const TRAY_ICON_WHITE: &[u8] = include_bytes!("../icons/tray-icon-white.png");

/// Whether closing the main window should hide it to the tray instead of
/// quitting. Defaults to true; the frontend syncs its persisted preference
/// into this on startup and whenever the user toggles it in Settings.
struct MinimizeToTrayState(Mutex<bool>);

#[tauri::command]
fn set_minimize_to_tray(state: State<MinimizeToTrayState>, enabled: bool) {
  *state.0.lock().unwrap() = enabled;
}

/// Picks a tray icon that contrasts with the current desktop color scheme
/// (e.g. KDE Plasma's panel theme) so it stays legible in either direction.
/// Detected once at startup; the icon does not live-update if the theme
/// changes while the app is running.
fn tray_icon_bytes() -> &'static [u8] {
  match dark_light::detect() {
    Ok(dark_light::Mode::Dark) => TRAY_ICON_WHITE,
    _ => TRAY_ICON_BLACK,
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_http::init())
    .manage(MinimizeToTrayState(Mutex::new(true)))
    .invoke_handler(tauri::generate_handler![
      set_minimize_to_tray,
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

      let show_hide = MenuItem::with_id(app, "show_hide", "Show/Hide SpotiDrome", true, None::<&str>)?;
      let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
      let menu = Menu::with_items(app, &[&show_hide, &quit])?;

      let icon = Image::from_bytes(tray_icon_bytes())?;

      TrayIconBuilder::new()
        .icon(icon)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
          "show_hide" => {
            if let Some(window) = app.get_webview_window("main") {
              if window.is_visible().unwrap_or(false) {
                let _ = window.hide();
              } else {
                let _ = window.show();
                let _ = window.set_focus();
              }
            }
          }
          "quit" => app.exit(0),
          _ => {}
        })
        .on_tray_icon_event(|tray, event| {
          if let TrayIconEvent::Click { .. } = event {
            let app = tray.app_handle();
            if let Some(window) = app.get_webview_window("main") {
              if window.is_visible().unwrap_or(false) {
                let _ = window.hide();
              } else {
                let _ = window.show();
                let _ = window.set_focus();
              }
            }
          }
        })
        .build(app)?;

      // Minimize to tray: closing the window hides it instead of quitting
      // the app. The app only fully exits via the tray menu's Quit item.
      if let Some(window) = app.get_webview_window("main") {
        window.clone().on_window_event(move |event| {
          if let tauri::WindowEvent::CloseRequested { api, .. } = event {
            let should_minimize = *window
              .app_handle()
              .state::<MinimizeToTrayState>()
              .0
              .lock()
              .unwrap();
            if should_minimize {
              api.prevent_close();
              let _ = window.hide();
            }
          }
        });
      }

      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
