import { invoke } from "@tauri-apps/api/core";

const command = (name: string) => `plugin:native-player|${name}`;

export interface AndroidPlayerState {
  positionSeconds: number;
  durationSeconds: number;
  isPlaying: boolean;
  ended: boolean;
  mediaId: string;
  playWhenReady: boolean;
}

export interface AndroidTrack { id: string; url: string; title: string; artist: string; album: string }
export interface AndroidQueue {
  tracks: AndroidTrack[];
  startIndex: number;
  positionSeconds: number;
  playWhenReady: boolean;
  repeat: string;
}
export function loadAndroidTrack(payload: AndroidQueue) {
  return invoke<void>(command("load"), { payload });
}
export function configureAndroid(bluetoothAutoResume: boolean) {
  return invoke<void>(command("configure"), { payload: { bluetoothAutoResume } });
}

export function playAndroid() { return invoke<void>(command("play")); }
export function pauseAndroid() { return invoke<void>(command("pause")); }
export function seekAndroid(seconds: number) {
  return invoke<void>(command("seek"), { payload: { seconds } });
}
export function setAndroidVolume(level: number) {
  return invoke<void>(command("set_volume"), { payload: { level } });
}
export function getAndroidPlayerState() {
  return invoke<AndroidPlayerState>(command("state"));
}
