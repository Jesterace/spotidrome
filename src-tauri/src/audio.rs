use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::os::unix::net::UnixStream;
#[cfg(target_os = "linux")]
use std::os::unix::process::CommandExt;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

pub struct AudioPlayer {
  sender: mpsc::Sender<AudioCommand>,
}

enum AudioCommand {
  Play(String),
  Pause,
  Resume,
  Stop,
  SetVolume(f32),
  Seek(f64),
  /// mpv audio-filter string; empty clears all filters.
  SetEqualizer(String),
  /// mpv `replaygain` mode: "no", "track" or "album".
  SetReplayGain(&'static str),
}

/// Centre frequencies (Hz) of the 10 equalizer bands, matching the frontend.
const EQ_FREQUENCIES: [u32; 10] = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const EQ_MAX_GAIN_DB: f32 = 12.0;

/// Builds an mpv `af` value: one octave-wide peaking filter per non-flat band,
/// followed by a pre-gain cut equal to the largest boost so boosted bands
/// can't push loud tracks into clipping. Returns "" when everything is flat.
fn equalizer_filter(gains: &[f32]) -> String {
  let mut filters = Vec::new();
  let mut max_boost: f32 = 0.0;
  for (freq, gain) in EQ_FREQUENCIES.iter().zip(gains.iter()) {
    let gain = if gain.is_finite() { gain.clamp(-EQ_MAX_GAIN_DB, EQ_MAX_GAIN_DB) } else { 0.0 };
    if gain.abs() < 0.05 {
      continue;
    }
    max_boost = max_boost.max(gain);
    filters.push(format!("equalizer=f={freq}:t=o:w=1:g={gain:.1}"));
  }
  if filters.is_empty() {
    return String::new();
  }
  if max_boost > 0.0 {
    filters.push(format!("volume={:.1}dB", -max_boost));
  }
  format!("lavfi=[{}]", filters.join(","))
}

/// One persistent mpv process, controlled through its JSON IPC socket.
///
/// Starting it with the app removes process startup from the first play. mpv
/// handles HTTP streaming, demuxing, caching, seeking, and the audio device;
/// the Tauri layer only translates player commands and forwards properties.
struct MpvBackend {
  child: Child,
  writer: UnixStream,
  socket_path: PathBuf,
  _temp_dir: tempfile::TempDir,
}

impl MpvBackend {
  fn start(app: AppHandle) -> Result<Self, String> {
    let temp_dir = tempfile::Builder::new()
        .prefix("spotidrome-mpv-")
        .tempdir()
        .map_err(|e| format!("failed to create temp dir: {}", e))?;
    let socket_path = temp_dir.path().join("mpv.sock");
    // No need to remove file, temp_dir is fresh.

    let mut command = Command::new("mpv");
    command
      .args([
        "--no-config",
        "--no-video",
        "--idle=yes",
        "--force-window=no",
        "--input-terminal=no",
        "--mute=no",
        // Try PipeWire first, then PulseAudio, then plain ALSA.
        "--ao=pipewire,pulse,alsa",
        "--audio-client-name=SpotiDrome",
        "--audio-device=auto",
        "--gapless-audio=yes",
        "--cache=yes",
        "--demuxer-max-bytes=32MiB",
        "--demuxer-readahead-secs=20",
      ])
      .arg(format!("--input-ipc-server={}", socket_path.display()))
      .stdin(Stdio::null())
      .stdout(Stdio::null())
      .stderr(Stdio::piped());

    // `app.exit()` terminates the Tauri process without unwinding every Rust
    // thread, so MpvBackend::drop is not guaranteed to run. On Linux, ask the
    // kernel to terminate mpv if its Tauri parent disappears for any reason.
    #[cfg(target_os = "linux")]
    unsafe {
      let parent_pid = libc::getpid();
      command.pre_exec(move || {
        if libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGTERM) == -1 {
          return Err(std::io::Error::last_os_error());
        }
        // Close the small race where the parent exits between spawn and prctl.
        if libc::getppid() != parent_pid {
          return Err(std::io::Error::new(
            std::io::ErrorKind::BrokenPipe,
            "Tauri parent exited while starting mpv",
          ));
        }
        Ok(())
      });
    }

    let mut child = command
      .spawn()
      .map_err(|error| format!("could not start mpv: {error}"))?;

    let deadline = Instant::now() + Duration::from_secs(5);
    let writer = loop {
      match UnixStream::connect(&socket_path) {
        Ok(stream) => break stream,
        Err(_) if Instant::now() < deadline => {
          if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            return Err(format!("mpv exited during startup with {status}"));
          }
          thread::sleep(Duration::from_millis(25));
        }
        Err(error) => return Err(format!("could not connect to mpv IPC: {error}")),
      }
    };

    if let Some(stderr) = child.stderr.take() {
      thread::spawn(move || {
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
          eprintln!("[mpv] {line}");
        }
      });
    }

    let reader = writer.try_clone().map_err(|error| error.to_string())?;
    thread::spawn(move || read_mpv_events(reader, app));

    let mut backend = Self { child, writer, socket_path, _temp_dir: temp_dir };
    backend.send(json!(["observe_property", 1, "time-pos"]))?;
    backend.send(json!(["observe_property", 2, "duration"]))?;
    Ok(backend)
  }

  fn send(&mut self, command: Value) -> Result<(), String> {
    let request = json!({ "command": command });
    serde_json::to_writer(&mut self.writer, &request).map_err(|error| error.to_string())?;
    self.writer.write_all(b"\n").map_err(|error| error.to_string())?;
    self.writer.flush().map_err(|error| error.to_string())
  }
}

impl Drop for MpvBackend {
  fn drop(&mut self) {
    let _ = self.send(json!(["quit"]));
    let deadline = Instant::now() + Duration::from_millis(500);
    while Instant::now() < deadline {
      if self.child.try_wait().ok().flatten().is_some() {
        let _ = fs::remove_file(&self.socket_path);
        return;
      }
      thread::sleep(Duration::from_millis(10));
    }
    let _ = self.child.kill();
    let _ = self.child.wait();
    let _ = fs::remove_file(&self.socket_path);
  }
}

fn read_mpv_events(stream: UnixStream, app: AppHandle) {
  for line in BufReader::new(stream).lines() {
    let line = match line {
      Ok(line) => line,
      Err(error) => {
        let _ = app.emit("audio://error", error.to_string());
        return;
      }
    };
    let Ok(message) = serde_json::from_str::<Value>(&line) else {
      continue;
    };

    if let Some(error) = message.get("error").and_then(Value::as_str).filter(|e| *e != "success") {
      let _ = app.emit("audio://error", format!("mpv command failed: {error}"));
    }

    match message.get("event").and_then(Value::as_str) {
      Some("property-change") => {
        let Some(value) = message.get("data").and_then(Value::as_f64) else {
          continue;
        };
        match message.get("name").and_then(Value::as_str) {
          Some("time-pos") => { let _ = app.emit("audio://position", value); }
          Some("duration") => { let _ = app.emit("audio://duration", value); }
          _ => {}
        }
      }
      Some("end-file") => match message.get("reason").and_then(Value::as_str) {
        Some("eof") => {
          let _ = app.emit("audio://ended", ());
        }
        Some("error") => {
          let detail = message
            .get("file_error")
            .and_then(Value::as_str)
            .unwrap_or("unknown error");
          let _ = app.emit("audio://load-failed", format!("could not play track: {detail}"));
        }
        // "stop", "quit" and "redirect" are consequences of our own commands.
        _ => {}
      },
      _ => {}
    }
  }
  // The loop only ends when mpv closes its side of the socket. During app
  // shutdown or a backend restart the emit lands in a dying window and is
  // dropped; otherwise it reports that mpv died underneath us.
  let _ = app.emit("audio://error", "mpv exited unexpectedly".to_string());
}

fn audio_thread(app: AppHandle, receiver: mpsc::Receiver<AudioCommand>) {
  let mut backend = match MpvBackend::start(app.clone()) {
    Ok(backend) => Some(backend),
    Err(error) => {
      let _ = app.emit("audio://error", error);
      None
    }
  };

  // Remembered so a restarted mpv gets the same equalizer and ReplayGain mode.
  let mut current_af = String::new();
  let mut current_replaygain: &'static str = "no";

  while let Ok(command) = receiver.recv() {
    let is_play = matches!(command, AudioCommand::Play(_));
    if let AudioCommand::SetEqualizer(af) = &command {
      current_af = af.clone();
    }
    if let AudioCommand::SetReplayGain(mode) = &command {
      current_replaygain = *mode;
    }
    let payload = match command {
      AudioCommand::Play(url) => json!(["loadfile", url, "replace"]),
      AudioCommand::Pause => json!(["set_property", "pause", true]),
      AudioCommand::Resume => json!(["set_property", "pause", false]),
      AudioCommand::Stop => json!(["stop"]),
      AudioCommand::SetVolume(level) => {
        json!(["set_property", "volume", level.clamp(0.0, 1.0) * 100.0])
      }
      AudioCommand::Seek(seconds) => json!(["seek", seconds.max(0.0), "absolute", "exact"]),
      AudioCommand::SetEqualizer(af) => json!(["set_property", "af", af]),
      AudioCommand::SetReplayGain(mode) => json!(["set_property", "replaygain", mode]),
    };

    if let Err(error) = send_reviving(&mut backend, &app, payload, &current_af, current_replaygain) {
      // A Play that can't reach mpv must fail like a bad track so the UI
      // reacts (skip or stop) instead of showing playback that isn't
      // happening.
      let event = if is_play { "audio://load-failed" } else { "audio://error" };
      let _ = app.emit(event, error);
    }
  }
}

/// Sends one command, replacing mpv with a fresh process if the current one
/// died. Volume is not carried over; the frontend re-sends it after every
/// `audio_play`. The equalizer is re-applied to the fresh process here.
fn send_reviving(
  backend: &mut Option<MpvBackend>,
  app: &AppHandle,
  payload: Value,
  current_af: &str,
  current_replaygain: &str,
) -> Result<(), String> {
  if let Some(existing) = backend.as_mut() {
    if existing.send(payload.clone()).is_ok() {
      return Ok(());
    }
    *backend = None; // Drop reaps the dead process before the restart.
  }
  let mut fresh = MpvBackend::start(app.clone())?;
  if !current_af.is_empty() {
    fresh.send(json!(["set_property", "af", current_af]))?;
  }
  if current_replaygain != "no" {
    fresh.send(json!(["set_property", "replaygain", current_replaygain]))?;
  }
  fresh.send(payload)?;
  *backend = Some(fresh);
  Ok(())
}

pub fn init(app: AppHandle) -> AudioPlayer {
  let (sender, receiver) = mpsc::channel();
  thread::spawn(move || audio_thread(app, receiver));
  AudioPlayer { sender }
}

#[tauri::command]
pub fn audio_play(state: State<AudioPlayer>, url: String) {
  let _ = state.sender.send(AudioCommand::Play(url));
}

#[tauri::command]
pub fn audio_pause(state: State<AudioPlayer>) {
  let _ = state.sender.send(AudioCommand::Pause);
}

#[tauri::command]
pub fn audio_resume(state: State<AudioPlayer>) {
  let _ = state.sender.send(AudioCommand::Resume);
}

#[tauri::command]
pub fn audio_stop(state: State<AudioPlayer>) {
  let _ = state.sender.send(AudioCommand::Stop);
}

#[tauri::command]
pub fn audio_set_volume(state: State<AudioPlayer>, level: f32) {
  let _ = state.sender.send(AudioCommand::SetVolume(level));
}

#[tauri::command]
pub fn audio_seek(state: State<AudioPlayer>, seconds: f64) {
  let _ = state.sender.send(AudioCommand::Seek(seconds));
}

/// ReplayGain volume levelling from the files' tags: "off", "track" or
/// "album". mpv also lowers the gain where needed to avoid clipping.
#[tauri::command]
pub fn audio_set_replaygain(state: State<AudioPlayer>, mode: String) {
  let mode = match mode.as_str() {
    "track" => "track",
    "album" => "album",
    _ => "no",
  };
  let _ = state.sender.send(AudioCommand::SetReplayGain(mode));
}

#[cfg(test)]
mod tests {
  use super::equalizer_filter;

  #[test]
  fn flat_eq_means_no_filter() {
    assert_eq!(equalizer_filter(&[0.0; 10]), "");
  }

  #[test]
  fn boosts_get_a_matching_pregain_cut() {
    let gains = [6.0, 5.0, 4.0, 2.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0];
    assert_eq!(
      equalizer_filter(&gains),
      "lavfi=[equalizer=f=31:t=o:w=1:g=6.0,equalizer=f=62:t=o:w=1:g=5.0,\
equalizer=f=125:t=o:w=1:g=4.0,equalizer=f=250:t=o:w=1:g=2.0,volume=-6.0dB]"
    );
  }

  #[test]
  fn cuts_only_need_no_pregain() {
    let mut gains = [0.0; 10];
    gains[9] = -3.0;
    assert_eq!(equalizer_filter(&gains), "lavfi=[equalizer=f=16000:t=o:w=1:g=-3.0]");
  }

  #[test]
  fn out_of_range_and_nan_are_tamed() {
    let mut gains = [0.0; 10];
    gains[0] = 50.0;
    gains[1] = f32::NAN;
    assert_eq!(
      equalizer_filter(&gains),
      "lavfi=[equalizer=f=31:t=o:w=1:g=12.0,volume=-12.0dB]"
    );
  }
}

/// `gains` are dB values for the 10 bands in `EQ_FREQUENCIES` order.
#[tauri::command]
pub fn audio_set_equalizer(state: State<AudioPlayer>, enabled: bool, gains: Vec<f32>) {
  let af = if enabled { equalizer_filter(&gains) } else { String::new() };
  let _ = state.sender.send(AudioCommand::SetEqualizer(af));
}
