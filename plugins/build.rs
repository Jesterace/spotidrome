const COMMANDS: &[&str] = &["configure", "load", "play", "pause", "seek", "set_volume", "state"];

fn main() {
  tauri_plugin::Builder::new(COMMANDS)
    .android_path("android")
    .ios_path("ios")
    .build();
}
