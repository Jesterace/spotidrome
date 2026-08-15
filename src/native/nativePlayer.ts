import { invoke } from "@tauri-apps/api/core";

const command = (name: string) => `plugin:native-player|${name}`;

export interface AndroidPlayerState {
  positionSeconds: number;
  durationSeconds: number;
  isPlaying: boolean;
  ended: boolean;
}

export function loadAndroidTrack(payload: {
  url: string;
  title: string;
  artist: string;
  album: string;
}) {
  return invoke<void>(command("load"), { payload });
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
