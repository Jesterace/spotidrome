import { describe, it, expect } from 'vitest';
import { formatDuration } from './format';

describe('formatDuration', () => {
  it('handles empty, null, and undefined inputs', () => {
    expect(formatDuration(undefined)).toBe('0:00');
    expect(formatDuration(null)).toBe('0:00');
    expect(formatDuration(0)).toBe('0:00');
  });

  it('handles negative inputs', () => {
    expect(formatDuration(-10)).toBe('0:00');
    expect(formatDuration(-3600)).toBe('0:00');
  });

  it('handles non-finite inputs', () => {
    expect(formatDuration(NaN)).toBe('0:00');
    expect(formatDuration(Infinity)).toBe('0:00');
    expect(formatDuration(-Infinity)).toBe('0:00');
  });

  it('formats seconds under a minute', () => {
    expect(formatDuration(1)).toBe('0:01');
    expect(formatDuration(9)).toBe('0:09');
    expect(formatDuration(10)).toBe('0:10');
    expect(formatDuration(59)).toBe('0:59');
  });

  it('formats minutes and seconds (under an hour)', () => {
    expect(formatDuration(60)).toBe('1:00');
    expect(formatDuration(61)).toBe('1:01');
    expect(formatDuration(599)).toBe('9:59');
    expect(formatDuration(600)).toBe('10:00');
    expect(formatDuration(3599)).toBe('59:59');
  });

  it('formats hours, minutes, and seconds', () => {
    expect(formatDuration(3600)).toBe('1:00:00');
    expect(formatDuration(3601)).toBe('1:00:01');
    expect(formatDuration(3661)).toBe('1:01:01');
    expect(formatDuration(7199)).toBe('1:59:59');
    expect(formatDuration(7200)).toBe('2:00:00');
    expect(formatDuration(36000)).toBe('10:00:00');
  });

  it('handles fractional seconds by flooring them', () => {
    expect(formatDuration(1.9)).toBe('0:01');
    expect(formatDuration(60.5)).toBe('1:00');
    expect(formatDuration(3601.99)).toBe('1:00:01');
  });
});
