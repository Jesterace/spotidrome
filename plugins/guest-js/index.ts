import { invoke } from '@tauri-apps/api/core'

const command = (name: string) => `plugin:native-player|${name}`

export const load = (payload: { tracks: { id: string; url: string; title: string; artist: string; album: string }[]; startIndex: number; positionSeconds: number; playWhenReady: boolean; repeat: string }) =>
  invoke<void>(command('load'), { payload })
export const play = () => invoke<void>(command('play'))
export const pause = () => invoke<void>(command('pause'))
export const seek = (seconds: number) => invoke<void>(command('seek'), { payload: { seconds } })
export const setVolume = (level: number) =>
  invoke<void>(command('set_volume'), { payload: { level } })
export const state = () => invoke(command('state'))

export const configure = (bluetoothAutoResume: boolean) => invoke<void>(command('configure'), { payload: { bluetoothAutoResume } })
