import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { create } from 'zustand';
function load(file, dependencies) {
  const exports = {};
  const source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  runInNewContext(compiled, { exports, require: name => {
    if (name === 'zustand') return { create };
    if (name in dependencies) return dependencies[name];
    throw Error(name);
  } });
  return exports;
}
function offline(invoke) {
  return load('store/offlineStore.ts', {
    'zustand/middleware': { persist: initializer => initializer },
    '@tauri-apps/api/core': { invoke, convertFileSrc: path => path },
    '../api/subsonic': { getDirectDownloadUrl: () => 'https://example.test/audio' },
    '../utils/platformFetch': { isTauriApp: () => true },
    './settingsStore': { useSettingsStore: { getState: () => ({ wifiOnlyDownloads: true, downloadQuality: 'original' }) } },
    '../utils/downloadQuality': { downloadProfile: () => ({ quality: 'original', extension: 'flac' }) },
  }).useOfflineStore;
}
test('local selection rejects missing, empty, partial and truncated entries', async () => {
  let size = 100;
  const store = offline(async () => size);
  store.setState({ tracks: { song: { status: 'downloaded', path: '/offline/song', size: 100 } } });
  assert.equal(await store.getState().localPath('song'), '/offline/song');
  for (size of [0, 99]) assert.equal(await store.getState().localPath('song'), undefined);
  store.setState({ tracks: { song: { status: 'downloading', path: '/offline/song.part' } } });
  size = 100;
  assert.equal(await store.getState().localPath('song'), undefined);
  assert.equal(await store.getState().localPath('absent'), undefined);
});
test('duplicates share one transfer; Wi-Fi policy is passed and completed size saved', async () => {
  let transfers = 0;
  const store = offline(async (command, args) => {
    if (command === 'offline_file_size') return 123;
    assert.equal(args.wifiOnly, true);
    transfers++;
    return '/offline/song';
  });
  await Promise.all([store.getState().download({}, { id: 'song' }), store.getState().download({}, { id: 'song' })]);
  assert.equal(transfers, 1);
  assert.equal(store.getState().tracks.song.size, 123);
  await store.getState().download({}, { id: 'song' });
  assert.equal(transfers, 1);
});
test('missing completed file is downloaded again and errors remain retryable', async () => {
  let transfers = 0;
  const store = offline(async command => {
    if (command === 'offline_file_size') return 0;
    transfers++;
    throw Error('Wi-Fi unavailable');
  });
  store.setState({ tracks: { song: { status: 'downloaded', path: '/offline/song' } } });
  await assert.rejects(store.getState().download({}, { id: 'song' }));
  assert.equal(store.getState().tracks.song.status, 'failed');
  await assert.rejects(store.getState().download({}, { id: 'song' }));
  assert.equal(transfers, 2);
});
test('Liked Songs counts failures, retains unliked downloads and respects disabling auto-download', async () => {
  const credentials = {};
  let enabled = true;
  const tracks = { unliked: { status: 'downloaded' } };
  const store = load('store/likedDownloadsStore.ts', {
    '../api/subsonic': { subsonicApi: { getStarred2: async () => ({ song: [{ id: 'a' }, { id: 'b' }] }) } },
    './offlineStore': { useOfflineStore: { getState: () => ({ tracks, download: async (_, song) => {
      if (song.id === 'b') throw Error('no connection');
      tracks[song.id] = { status: 'downloaded' };
    } }) } },
    './settingsStore': { useSettingsStore: { getState: () => ({ autoDownloadLiked: enabled }) } },
    './authStore': { useAuthStore: { getState: () => ({ credentials }) } },
  }).useLikedDownloadsStore;
  await store.getState().run(credentials);
  assert.equal(store.getState().completed, 1);
  assert.equal(store.getState().failed, 1);
  assert.equal(store.getState().running, false);
  assert.equal(tracks.unliked.status, 'downloaded');
  enabled = false;
  await store.getState().run(credentials, true);
  assert.equal(store.getState().completed, 0);
});
