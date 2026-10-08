import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/utils/downloadQuality.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { downloadProfile, normalizeDownloadQuality } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

test('original FLAC bypasses the transcoding stream and keeps its extension', () => {
  assert.deepEqual(downloadProfile('original', 'flac'), { endpoint: 'download', params: {}, extension: 'flac', quality: 'original' });
});
for (const rate of [128, 192, 320]) {
  test(`FLAC requested as MP3 ${rate} uses stream with correct bitrate and file extension`, () => {
    const profile = downloadProfile(`mp3-${rate}`, 'flac');
    assert.equal(profile.endpoint, 'stream');
    assert.equal(profile.extension, 'mp3');
    assert.deepEqual(profile.params, { format: 'mp3', maxBitRate: rate, estimateContentLength: 'false' });
  });
}
test('old or invalid saved settings safely retain original downloads', () => {
  for (const value of [undefined, null, '', 'mp3-999', {}, 192]) {
    assert.equal(normalizeDownloadQuality(value), 'original');
    assert.equal(downloadProfile(value).extension, 'audio');
    assert.equal(downloadProfile(value).endpoint, 'download');
  }
});
