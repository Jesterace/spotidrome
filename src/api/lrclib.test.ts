import { describe, it, expect } from 'vitest';
import { parseLrc } from './lrclib';

describe('parseLrc', () => {
  it('parses typical LRC inputs with fractional seconds', () => {
    const lrc = `[01:23.456] This is a test
[01:25.000] Another line`;
    const lines = parseLrc(lrc);
    expect(lines).toEqual([
      { start: 1 * 60000 + 23 * 1000 + 456, value: 'This is a test' },
      { start: 1 * 60000 + 25 * 1000 + 0, value: 'Another line' },
    ]);
  });

  it('parses LRC inputs missing fractional seconds', () => {
    const lrc = `[01:23] This is a test`;
    const lines = parseLrc(lrc);
    expect(lines).toEqual([
      { start: 1 * 60000 + 23 * 1000, value: 'This is a test' },
    ]);
  });

  it('skips invalid timestamps', () => {
    const lrc = `[01:23] Valid line
[invalid] Invalid line
[01:25] Another valid line`;
    const lines = parseLrc(lrc);
    expect(lines).toEqual([
      { start: 1 * 60000 + 23 * 1000, value: 'Valid line' },
      { start: 1 * 60000 + 25 * 1000, value: 'Another valid line' },
    ]);
  });

  it('pads fractional seconds correctly', () => {
    // .2 means 200ms, .12 means 120ms
    const lrc = `[00:01.2] Two hundred ms
[00:01.12] One hundred twenty ms`;
    const lines = parseLrc(lrc);
    expect(lines).toEqual([
      { start: 1000 + 200, value: 'Two hundred ms' },
      { start: 1000 + 120, value: 'One hundred twenty ms' },
    ]);
  });

  it('trims whitespace from lyrics', () => {
    const lrc = `[01:23.456]    Text with leading and trailing spaces    `;
    const lines = parseLrc(lrc);
    expect(lines).toEqual([
      { start: 1 * 60000 + 23 * 1000 + 456, value: 'Text with leading and trailing spaces' },
    ]);
  });
});
