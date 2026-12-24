use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::os::unix::net::UnixStream;
#[cfg(target_os = "linux")]
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

pub struct AudioPlayer {
  sender: mpsc::Sender<AudioCommand>,
}

/// Delivers one `audio://…` event to the frontend. A plain closure so tests
/// can drive a real mpv without a Tauri window.
type EventSink = Arc<dyn Fn(&str, Value) + Send + Sync>;

/// One song to load. `key` is chosen by the frontend, unique per load, and
/// comes back on every event so late events of a replaced song can be told
/// apart from the current one's.
struct Source {
  key: u64,
  /// The downloaded copy, if the song has one.
  path: Option<String>,
  /// Streaming address.
  url: String,
}

impl Source {
  /// The downloaded file if it's still there, otherwise the stream.
  fn target(&self) -> &str {
    match &self.path {
      Some(path) if Path::new(path).is_file() => path,
      _ => &self.url,
    }
  }
}

enum AudioCommand {
  Play(Source),
  /// Replaces whatever is lined up after the current song; None clears it.
  SetNext(Option<Source>),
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

/// mpv echoes a command's `request_id` in its reply. The replies we care about:
/// the length query below, and song loads (`LOAD_ID_BASE` + the song's key),
/// which tell us the playlist entry id mpv gave that song.
const DURATION_REQUEST_ID: u64 = 1;
const LOAD_ID_BASE: u64 = 1000;

/// How long before the end of a song mpv opens the next one. mpv does that only
/// once per song, so if it happened right away, changing the queue afterwards
/// would leave the wrong song opened and bring the gap back.
const PREFETCH_SECS: f64 = 20.0;

fn load_command(source: &Source, mode: &str) -> Request {
  Request {
    command: json!(["loadfile", source.target(), mode]),
    id: LOAD_ID_BASE + source.key,
  }
}

/// One mpv IPC command. Id 0 means "reply not needed".
struct Request {
  command: Value,
  id: u64,
}

impl From<Value> for Request {
  fn from(command: Value) -> Self {
    Self { command, id: 0 }
  }
}

fn write_request(stream: &Mutex<UnixStream>, request: &Request) -> Result<(), String> {
  let mut line = json!({ "command": request.command, "request_id": request.id }).to_string();
  line.push('\n');
  let mut stream = stream.lock().map_err(|error| error.to_string())?;
  stream.write_all(line.as_bytes()).map_err(|error| error.to_string())
}

/// One persistent mpv process, controlled through its JSON IPC socket.
///
/// Starting it with the app removes process startup from the first play. mpv
/// handles HTTP streaming, demuxing, caching, seeking, and the audio device;
/// the Tauri layer only translates player commands and forwards properties.
struct MpvBackend {
  child: Child,
  /// Shared with the event reader, which asks for each new song's length.
  writer: Arc<Mutex<UnixStream>>,
  socket_path: PathBuf,
  _temp_dir: tempfile::TempDir,
}

impl MpvBackend {
  fn start(sink: EventSink, extra_args: &[&str]) -> Result<Self, String> {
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
        // Switched on near the end of each song, see PREFETCH_SECS.
        "--prefetch-playlist=no",
        // Never hand a failed Navidrome stream to yt-dlp; just report it.
        "--ytdl=no",
        "--cache=yes",
        "--demuxer-max-bytes=32MiB",
        "--demuxer-readahead-secs=20",
      ])
      .args(extra_args)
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
    let writer = Arc::new(Mutex::new(writer));
    let reader_writer = writer.clone();
    thread::spawn(move || read_mpv_events(reader, &reader_writer, &sink));

    let backend = Self { child, writer, socket_path, _temp_dir: temp_dir };
    backend.send(json!(["observe_property", 1, "time-pos"]))?;
    backend.send(json!(["observe_property", 2, "duration"]))?;
    backend.send(json!(["observe_property", 3, "idle-active"]))?;
    Ok(backend)
  }

  fn send(&self, request: impl Into<Request>) -> Result<(), String> {
    write_request(&self.writer, &request.into())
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

/// What the reader thread should do about a message from mpv.
#[derive(Debug, PartialEq)]
enum Reaction {
  Emit(&'static str, Value),
  QueryDuration,
  /// Allow or forbid mpv to open the lined-up song already.
  Prefetch(bool),
}

/// Turns mpv's messages into frontend events, keeping track of which song mpv
/// is on. mpv replies to a load before it announces that file, so the entry id
/// is always known by the time it matters.
#[derive(Default)]
struct Translator {
  /// mpv playlist entry id -> song key.
  keys: HashMap<i64, u64>,
  current: Option<u64>,
  /// A song that played to its end with nothing (yet) started after it.
  finished: Option<u64>,
  /// Length of the current song, once known.
  duration: Option<f64>,
  prefetching: bool,
}

impl Translator {
  fn handle(&mut self, message: &Value) -> Vec<Reaction> {
    use Reaction::{Emit, Prefetch, QueryDuration};

    let Some(event) = message.get("event").and_then(Value::as_str) else {
      return self.handle_reply(message);
    };
    let entry_key = message
      .get("playlist_entry_id")
      .and_then(Value::as_i64)
      .and_then(|id| self.keys.get(&id).copied());

    match event {
      "start-file" => {
        self.current = entry_key;
        self.finished = None;
        self.duration = None;
        let mut reactions = Vec::new();
        if std::mem::take(&mut self.prefetching) {
          reactions.push(Prefetch(false));
        }
        if let Some(key) = entry_key {
          // Entries never come back once passed; forget all older ones.
          self.keys.retain(|_, k| *k >= key);
          reactions.push(Emit("audio://started", json!({ "key": key })));
        }
        return reactions;
      }
      // Two songs of the same length in a row don't count as a change of the
      // observed "duration" property, so ask for it explicitly.
      "file-loaded" => return vec![QueryDuration],
      "property-change" => {
        let data = message.get("data");
        match message.get("name").and_then(Value::as_str) {
          Some("time-pos") => {
            let mut reactions = self.value_event("audio://position", data);
            if let (Some(position), Some(duration)) = (data.and_then(Value::as_f64), self.duration) {
              if !self.prefetching && duration - position < PREFETCH_SECS {
                self.prefetching = true;
                reactions.push(Prefetch(true));
              }
            }
            return reactions;
          }
          Some("duration") => return self.duration_event(data),
          // Ran out of songs. (When a next song is lined up mpv goes straight
          // on to it and only "started" is reported.)
          Some("idle-active") if data == Some(&Value::Bool(true)) => {
            if let Some(key) = self.finished.take() {
              return vec![Emit("audio://ended", json!({ "key": key }))];
            }
          }
          _ => {}
        }
      }
      "end-file" => match message.get("reason").and_then(Value::as_str) {
        Some("eof") => self.finished = entry_key,
        Some("error") => {
          let detail = message
            .get("file_error")
            .and_then(Value::as_str)
            .unwrap_or("unknown error");
          return vec![Emit(
            "audio://load-failed",
            json!({ "key": entry_key, "message": format!("could not play track: {detail}") }),
          )];
        }
        // "stop", "quit" and "redirect" are consequences of our own commands.
        _ => {}
      },
      _ => {}
    }
    Vec::new()
  }

  fn handle_reply(&mut self, message: &Value) -> Vec<Reaction> {
    let id = message.get("request_id").and_then(Value::as_u64).unwrap_or(0);
    if id == DURATION_REQUEST_ID {
      let data = message.get("data").filter(|data| data.is_number());
      if data.is_none() && self.duration.is_none() && !self.prefetching {
        // No known end to wait for.
        self.prefetching = true;
        return vec![Reaction::Prefetch(true)];
      }
      return self.duration_event(data);
    }
    if let Some(error) = message.get("error").and_then(Value::as_str).filter(|e| *e != "success") {
      return vec![Reaction::Emit("audio://error", json!(format!("mpv command failed: {error}")))];
    }
    if id >= LOAD_ID_BASE {
      if let Some(entry) = message.pointer("/data/playlist_entry_id").and_then(Value::as_i64) {
        self.keys.insert(entry, id - LOAD_ID_BASE);
      }
    }
    Vec::new()
  }

  fn duration_event(&mut self, data: Option<&Value>) -> Vec<Reaction> {
    if let Some(duration) = data.and_then(Value::as_f64) {
      self.duration = Some(duration);
    }
    self.value_event("audio://duration", data)
  }

  fn value_event(&self, name: &'static str, data: Option<&Value>) -> Vec<Reaction> {
    match (self.current, data.and_then(Value::as_f64)) {
      (Some(key), Some(value)) => {
        vec![Reaction::Emit(name, json!({ "key": key, "value": value }))]
      }
      _ => Vec::new(),
    }
  }
}

fn read_mpv_events(stream: UnixStream, writer: &Mutex<UnixStream>, sink: &EventSink) {
  let mut translator = Translator::default();
  for line in BufReader::new(stream).lines() {
    let line = match line {
      Ok(line) => line,
      Err(error) => {
        sink("audio://error", json!(error.to_string()));
        return;
      }
    };
    let Ok(message) = serde_json::from_str::<Value>(&line) else {
      continue;
    };
    for reaction in translator.handle(&message) {
      match reaction {
        Reaction::Emit(name, payload) => sink(name, payload),
        Reaction::QueryDuration => {
          let _ = write_request(
            writer,
            &Request { command: json!(["get_property", "duration"]), id: DURATION_REQUEST_ID },
          );
        }
        Reaction::Prefetch(on) => {
          let _ = write_request(writer, &json!(["set_property", "prefetch-playlist", on]).into());
        }
      }
    }
  }
  // The loop only ends when mpv closes its side of the socket. During app
  // shutdown or a backend restart the emit lands in a dying window and is
  // dropped; otherwise it reports that mpv died underneath us.
  sink("audio://error", json!("mpv exited unexpectedly"));
}

/// Owns the mpv process and restarts it when it dies.
struct Player {
  sink: EventSink,
  extra_args: &'static [&'static str],
  backend: Option<MpvBackend>,
  // Remembered so a restarted mpv gets the same equalizer and ReplayGain mode.
  current_af: String,
  current_replaygain: &'static str,
}

impl Player {
  fn new(sink: EventSink, extra_args: &'static [&'static str]) -> Self {
    let backend = match MpvBackend::start(sink.clone(), extra_args) {
      Ok(backend) => Some(backend),
      Err(error) => {
        sink("audio://error", json!(error));
        None
      }
    };
    Self { sink, extra_args, backend, current_af: String::new(), current_replaygain: "no" }
  }

  fn handle(&mut self, command: AudioCommand) {
    let mut play_key = None;
    let request: Request = match command {
      AudioCommand::Play(source) => {
        play_key = Some(source.key);
        // "replace" also drops whatever was lined up.
        load_command(&source, "replace")
      }
      AudioCommand::SetNext(source) => {
        self.set_next(source);
        return;
      }
      AudioCommand::Pause => json!(["set_property", "pause", true]).into(),
      AudioCommand::Resume => json!(["set_property", "pause", false]).into(),
      AudioCommand::Stop => json!(["stop"]).into(),
      AudioCommand::SetVolume(level) => {
        json!(["set_property", "volume", level.clamp(0.0, 1.0) * 100.0]).into()
      }
      AudioCommand::Seek(seconds) => json!(["seek", seconds.max(0.0), "absolute", "exact"]).into(),
      AudioCommand::SetEqualizer(af) => {
        self.current_af = af;
        json!(["set_property", "af", self.current_af]).into()
      }
      AudioCommand::SetReplayGain(mode) => {
        self.current_replaygain = mode;
        json!(["set_property", "replaygain", mode]).into()
      }
    };

    if let Err(error) = self.send_reviving(request) {
      // A Play that can't reach mpv must fail like a bad track so the UI
      // reacts (skip or stop) instead of showing playback that isn't
      // happening.
      match play_key {
        Some(key) => (self.sink)("audio://load-failed", json!({ "key": key, "message": error })),
        None => (self.sink)("audio://error", json!(error)),
      }
    }
  }

  /// Only touches a living mpv: a dead one has no current song for this to
  /// follow, and the frontend lines the next song up again after every play.
  fn set_next(&self, source: Option<Source>) {
    let Some(backend) = &self.backend else { return };
    // Removes every entry except the one playing.
    let cleared = backend.send(json!(["playlist-clear"]));
    if let (Ok(()), Some(source)) = (cleared, source) {
      let _ = backend.send(load_command(&source, "append"));
    }
  }

  /// Sends one command, replacing mpv with a fresh process if the current one
  /// died. Volume is not carried over; the frontend re-sends it after every
  /// `audio_play`. The equalizer is re-applied to the fresh process here.
  fn send_reviving(&mut self, request: Request) -> Result<(), String> {
    if let Some(existing) = &self.backend {
      if write_request(&existing.writer, &request).is_ok() {
        return Ok(());
      }
      self.backend = None; // Drop reaps the dead process before the restart.
    }
    let fresh = MpvBackend::start(self.sink.clone(), self.extra_args)?;
    if !self.current_af.is_empty() {
      fresh.send(json!(["set_property", "af", self.current_af]))?;
    }
    if self.current_replaygain != "no" {
      fresh.send(json!(["set_property", "replaygain", self.current_replaygain]))?;
    }
    fresh.send(request)?;
    self.backend = Some(fresh);
    Ok(())
  }
}

pub fn init(app: AppHandle) -> AudioPlayer {
  let (sender, receiver) = mpsc::channel();
  let sink: EventSink = Arc::new(move |name, payload| {
    let _ = app.emit(name, payload);
  });
  thread::spawn(move || {
    let mut player = Player::new(sink, &[]);
    while let Ok(command) = receiver.recv() {
      player.handle(command);
    }
  });
  AudioPlayer { sender }
}

#[tauri::command]
pub fn audio_play(state: State<AudioPlayer>, key: u64, path: Option<String>, url: String) {
  let _ = state.sender.send(AudioCommand::Play(Source { key, path, url }));
}

/// Lines up the song mpv moves on to by itself, without a gap, when the
/// current one ends. Without a key, nothing is lined up.
#[tauri::command]
pub fn audio_set_next(
  state: State<AudioPlayer>,
  key: Option<u64>,
  path: Option<String>,
  url: Option<String>,
) {
  let source = match (key, url) {
    (Some(key), Some(url)) => Some(Source { key, path, url }),
    _ => None,
  };
  let _ = state.sender.send(AudioCommand::SetNext(source));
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

/// `gains` are dB values for the 10 bands in `EQ_FREQUENCIES` order.
#[tauri::command]
pub fn audio_set_equalizer(state: State<AudioPlayer>, enabled: bool, gains: Vec<f32>) {
  let af = if enabled { equalizer_filter(&gains) } else { String::new() };
  let _ = state.sender.send(AudioCommand::SetEqualizer(af));
}

#[cfg(test)]
mod tests {
  use super::*;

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

  // ---- message translation -------------------------------------------------

  fn loaded(translator: &mut Translator, key: u64, entry: i64) {
    let reply = json!({
      "request_id": LOAD_ID_BASE + key, "error": "success", "data": { "playlist_entry_id": entry },
    });
    assert_eq!(translator.handle(&reply), vec![]);
  }

  fn event(name: &str, entry: i64) -> Value {
    json!({ "event": name, "playlist_entry_id": entry })
  }

  #[test]
  fn moving_on_to_the_next_song_reports_started_not_ended() {
    let mut t = Translator::default();
    loaded(&mut t, 7, 1);
    loaded(&mut t, 8, 2);
    assert_eq!(
      t.handle(&event("start-file", 1)),
      vec![Reaction::Emit("audio://started", json!({ "key": 7 }))]
    );
    assert_eq!(t.handle(&json!({ "event": "end-file", "reason": "eof", "playlist_entry_id": 1 })), vec![]);
    assert_eq!(
      t.handle(&event("start-file", 2)),
      vec![Reaction::Emit("audio://started", json!({ "key": 8 }))]
    );
    // Nothing is left over to be reported as "ended" later.
    let idle = json!({ "event": "property-change", "name": "idle-active", "data": true });
    assert_eq!(t.handle(&idle), vec![]);
  }

  #[test]
  fn running_out_of_songs_reports_ended_once() {
    let mut t = Translator::default();
    loaded(&mut t, 7, 1);
    t.handle(&event("start-file", 1));
    t.handle(&json!({ "event": "end-file", "reason": "eof", "playlist_entry_id": 1 }));
    let idle = json!({ "event": "property-change", "name": "idle-active", "data": true });
    assert_eq!(t.handle(&idle), vec![Reaction::Emit("audio://ended", json!({ "key": 7 }))]);
    assert_eq!(t.handle(&idle), vec![]);
  }

  #[test]
  fn positions_carry_the_key_of_the_song_mpv_is_on() {
    let mut t = Translator::default();
    let position = json!({ "event": "property-change", "name": "time-pos", "data": 1.5 });
    assert_eq!(t.handle(&position), vec![]);
    loaded(&mut t, 7, 1);
    t.handle(&event("start-file", 1));
    // Song 9 was requested but mpv hasn't started it yet.
    loaded(&mut t, 9, 2);
    assert_eq!(
      t.handle(&position),
      vec![Reaction::Emit("audio://position", json!({ "key": 7, "value": 1.5 }))]
    );
  }

  #[test]
  fn opens_the_next_song_only_near_the_end() {
    let mut t = Translator::default();
    let at = |t: &mut Translator, seconds: f64| {
      t.handle(&json!({ "event": "property-change", "name": "time-pos", "data": seconds }))
        .contains(&Reaction::Prefetch(true))
    };
    loaded(&mut t, 7, 1);
    loaded(&mut t, 8, 2);
    t.handle(&event("start-file", 1));
    t.handle(&json!({ "event": "property-change", "name": "duration", "data": 200.0 }));
    assert!(!at(&mut t, 100.0));
    assert!(at(&mut t, 181.0));
    assert!(!at(&mut t, 182.0)); // once is enough
    assert_eq!(t.handle(&event("start-file", 2))[0], Reaction::Prefetch(false));
    // The old song's length must not be used for the new one.
    assert!(!at(&mut t, 0.0));
    // Unknown length: don't wait for an end we can't see coming.
    let unknown = json!({ "request_id": DURATION_REQUEST_ID, "error": "property unavailable" });
    assert_eq!(t.handle(&unknown), vec![Reaction::Prefetch(true)]);
  }

  // ---- real mpv, silent (null output) --------------------------------------

  const SILENT: &[&str] = &["--ao=null"];

  struct Rig {
    player: Player,
    events: mpsc::Receiver<(String, Value)>,
    dir: tempfile::TempDir,
  }

  impl Rig {
    fn new() -> Self {
      let (tx, events) = mpsc::channel();
      let tx = Mutex::new(tx);
      let sink: EventSink = Arc::new(move |name: &str, payload| {
        let _ = tx.lock().unwrap().send((name.to_string(), payload));
      });
      let player = Player::new(sink, SILENT);
      assert!(player.backend.is_some(), "these tests need mpv installed");
      Self { player, events, dir: tempfile::tempdir().unwrap() }
    }

    /// Writes a WAV file with a quiet tone and returns its path.
    fn song(&self, name: &str, seconds: f64) -> String {
      let rate = 44100u32;
      let samples = (f64::from(rate) * seconds) as u32;
      let mut wav = Vec::new();
      wav.extend(b"RIFF");
      wav.extend((36 + samples * 2).to_le_bytes());
      wav.extend(b"WAVEfmt ");
      wav.extend(16u32.to_le_bytes());
      wav.extend(1u16.to_le_bytes());
      wav.extend(1u16.to_le_bytes());
      wav.extend(rate.to_le_bytes());
      wav.extend((rate * 2).to_le_bytes());
      wav.extend(2u16.to_le_bytes());
      wav.extend(16u16.to_le_bytes());
      wav.extend(b"data");
      wav.extend((samples * 2).to_le_bytes());
      for i in 0..samples {
        wav.extend((((f64::from(i) * 0.05).sin() * 1000.0) as i16).to_le_bytes());
      }
      let path = self.dir.path().join(name);
      fs::write(&path, wav).unwrap();
      path.to_string_lossy().into_owned()
    }

    fn play(&mut self, key: u64, path: &str) {
      self.player.handle(AudioCommand::Play(local(key, path)));
    }

    fn next(&mut self, key: u64, path: &str) {
      self.player.handle(AudioCommand::SetNext(Some(local(key, path))));
    }

    /// Collects everything up to and including the wanted event.
    fn until(&self, name: &str, key: u64) -> Vec<(String, Value)> {
      let deadline = Instant::now() + Duration::from_secs(10);
      let mut seen = Vec::new();
      loop {
        let left = deadline.saturating_duration_since(Instant::now());
        let Ok(event) = self.events.recv_timeout(left) else {
          panic!("no {name} for song {key}; saw {seen:?}");
        };
        let hit = event.0 == name && event.1["key"] == key;
        seen.push(event);
        if hit {
          return seen;
        }
      }
    }
  }

  /// A dead streaming address, so only the file can work.
  fn local(key: u64, path: &str) -> Source {
    Source { key, path: Some(path.into()), url: "http://127.0.0.1:9/unreachable".into() }
  }

  fn has(events: &[(String, Value)], name: &str) -> bool {
    events.iter().any(|(n, _)| n == name)
  }

  #[test]
  fn plays_downloads_back_to_back_with_the_server_unreachable() {
    let mut rig = Rig::new();
    // Same length on purpose: mpv reports no duration change for the second.
    let (a, b) = (rig.song("a.wav", 1.0), rig.song("b.wav", 1.0));
    rig.play(1, &a);
    rig.next(2, &b);
    let first = rig.until("audio://started", 2);
    assert!(!has(&first, "audio://ended"), "{first:?}");
    let second = rig.until("audio://ended", 2);
    assert!(
      second.iter().any(|(n, p)| n == "audio://duration" && p["key"] == 2 && p["value"] == 1.0),
      "{second:?}"
    );
    assert!(!has(&first, "audio://load-failed") && !has(&second, "audio://load-failed"));
  }

  #[test]
  fn replacing_or_clearing_the_next_song_takes_effect() {
    let mut rig = Rig::new();
    let (a, b, c) = (rig.song("a.wav", 1.0), rig.song("b.wav", 0.6), rig.song("c.wav", 0.8));
    rig.play(1, &a);
    rig.next(2, &b);
    rig.next(3, &c);
    let seen = rig.until("audio://started", 3);
    assert!(!seen.iter().any(|(_, p)| p["key"] == 2), "{seen:?}");
    rig.next(4, &b);
    rig.player.handle(AudioCommand::SetNext(None));
    let seen = rig.until("audio://ended", 3);
    assert!(!seen.iter().any(|(_, p)| p["key"] == 4), "{seen:?}");
  }

  #[test]
  fn picking_another_song_drops_the_lined_up_one() {
    let mut rig = Rig::new();
    let (a, b) = (rig.song("a.wav", 5.0), rig.song("b.wav", 0.6));
    rig.play(1, &a);
    rig.next(2, &a);
    rig.until("audio://started", 1);
    rig.play(3, &b);
    let seen = rig.until("audio://ended", 3);
    assert!(!seen.iter().any(|(_, p)| p["key"] == 2), "{seen:?}");
  }

  #[test]
  fn unplayable_file_fails_under_its_own_key() {
    let mut rig = Rig::new();
    let a = rig.song("a.wav", 0.6);
    let broken = rig.dir.path().join("broken.mp3");
    fs::write(&broken, "not music").unwrap();
    rig.play(1, &a);
    rig.next(2, &broken.to_string_lossy());
    let seen = rig.until("audio://load-failed", 2);
    assert!(seen.iter().any(|(n, p)| n == "audio://started" && p["key"] == 2), "{seen:?}");
  }

  #[test]
  fn missing_download_falls_back_to_the_stream() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("song.flac");
    let source = local(1, &file.to_string_lossy());
    assert_eq!(source.target(), source.url);
    fs::write(&file, "x").unwrap();
    assert_eq!(source.target(), file.to_string_lossy());
  }

  #[test]
  fn crashed_mpv_is_restarted_with_equalizer_and_gapless_next() {
    let mut rig = Rig::new();
    let (a, b) = (rig.song("a.wav", 0.8), rig.song("b.wav", 0.6));
    rig.player.handle(AudioCommand::SetEqualizer(equalizer_filter(&[3.0; 10])));
    rig.player.handle(AudioCommand::SetReplayGain("track"));
    rig.play(1, &a);
    rig.until("audio://started", 1);
    let old = rig.player.backend.as_mut().unwrap();
    old.child.kill().unwrap();
    old.child.wait().unwrap();
    // Lining a song up must not start an mpv that has nothing to play.
    rig.next(2, &b);
    rig.play(3, &a);
    rig.next(4, &b);
    rig.until("audio://started", 3);
    let socket = &rig.player.backend.as_ref().unwrap().socket_path;
    let probe = UnixStream::connect(socket).unwrap();
    probe.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
    let probe_writer = Mutex::new(probe.try_clone().unwrap());
    let mut replies = BufReader::new(probe).lines();
    let mut get = |property: &str| -> Value {
      let request = Request { command: json!(["get_property", property]), id: 50 };
      write_request(&probe_writer, &request).unwrap();
      loop {
        let reply: Value = serde_json::from_str(&replies.next().unwrap().unwrap()).unwrap();
        if reply["request_id"] == 50 {
          return reply["data"].clone();
        }
      }
    };
    assert_eq!(get("replaygain"), "track");
    assert_eq!(get("af")[0]["name"], "lavfi");
    rig.until("audio://started", 4);
    rig.until("audio://ended", 4);
  }
}
