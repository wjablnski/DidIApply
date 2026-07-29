import { describe, expect, it } from 'vitest';

import {
  dayKey,
  defaultTimeZone,
  resolveTimeZone,
  shiftDayKey,
  TIMEZONE_COOKIE,
} from './timezone';

describe('resolveTimeZone', () => {
  it('passes a real IANA zone through unchanged', () => {
    expect(resolveTimeZone('Europe/Warsaw')).toBe('Europe/Warsaw');
    expect(resolveTimeZone('America/New_York')).toBe('America/New_York');
    expect(resolveTimeZone('UTC')).toBe('UTC');
  });

  it('trims surrounding whitespace before resolving', () => {
    expect(resolveTimeZone('  Europe/Warsaw  ')).toBe('Europe/Warsaw');
  });

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['empty', ''],
    ['whitespace', '   '],
    ['unknown zone', 'Not/AZone'],
    ['injection-shaped', "Europe/Warsaw'); drop table users;--"],
    ['over-long', `Europe/${'a'.repeat(200)}`],
    ['non-string', 123 as unknown as string],
  ])('falls back to UTC for %s, without throwing', (_label, value) => {
    expect(() => resolveTimeZone(value)).not.toThrow();
    expect(resolveTimeZone(value)).toBe(defaultTimeZone);
  });

  it('exports a stable cookie name', () => {
    expect(TIMEZONE_COOKIE).toBe('DIA_TZ');
  });
});

describe('dayKey', () => {
  it('buckets a late-evening instant into the viewer local day, not the UTC one', () => {
    // The case the whole feature exists for: 23:30 UTC is already tomorrow in
    // Warsaw (UTC+1 in mid-March — DST does not begin until the 29th), so a
    // Polish evening applier must not see "0 today".
    const evening = '2026-03-15T23:30:00Z';
    expect(dayKey(evening, 'UTC')).toBe('2026-03-15');
    expect(dayKey(evening, 'Europe/Warsaw')).toBe('2026-03-16');
  });

  it('buckets an early-morning instant back into the previous local day where it belongs', () => {
    const earlyUtc = '2026-03-16T03:00:00Z';
    expect(dayKey(earlyUtc, 'America/New_York')).toBe('2026-03-15');
  });

  it('accepts an epoch number and a Date as well as an ISO string', () => {
    const ms = Date.parse('2026-03-15T12:00:00Z');
    expect(dayKey(ms, 'UTC')).toBe('2026-03-15');
    expect(dayKey(new Date(ms), 'UTC')).toBe('2026-03-15');
  });

  it('returns an empty key for an unparseable instant instead of throwing', () => {
    expect(dayKey('not-a-date', 'UTC')).toBe('');
  });

  it('is correct across the 23-hour spring-forward day', () => {
    // Europe/Warsaw springs forward 2026-03-29 at 02:00 local.
    expect(dayKey('2026-03-29T00:30:00Z', 'Europe/Warsaw')).toBe('2026-03-29');
    expect(dayKey('2026-03-29T23:30:00Z', 'Europe/Warsaw')).toBe('2026-03-30');
  });

  it('is correct across the 25-hour autumn fall-back day', () => {
    // Europe/Warsaw falls back 2026-10-25 at 03:00 local.
    expect(dayKey('2026-10-24T23:00:00Z', 'Europe/Warsaw')).toBe('2026-10-25');
    expect(dayKey('2026-10-25T22:30:00Z', 'Europe/Warsaw')).toBe('2026-10-25');
    expect(dayKey('2026-10-25T23:30:00Z', 'Europe/Warsaw')).toBe('2026-10-26');
  });
});

describe('shiftDayKey', () => {
  it('walks backwards and forwards on the calendar', () => {
    expect(shiftDayKey('2026-03-16', 1)).toBe('2026-03-15');
    expect(shiftDayKey('2026-03-16', -1)).toBe('2026-03-17');
    expect(shiftDayKey('2026-03-16', 0)).toBe('2026-03-16');
  });

  it('crosses month and year boundaries', () => {
    expect(shiftDayKey('2026-03-01', 1)).toBe('2026-02-28');
    expect(shiftDayKey('2026-01-01', 1)).toBe('2025-12-31');
  });

  it('steps a whole calendar day across a DST transition', () => {
    // The 23-hour day: one calendar day back from the 30th is still the 29th,
    // which is the point of walking the key rather than the instant.
    expect(shiftDayKey('2026-03-30', 1)).toBe('2026-03-29');
    expect(shiftDayKey('2026-10-26', 1)).toBe('2026-10-25');
  });

  it('returns an empty key for a malformed key', () => {
    expect(shiftDayKey('nope', 1)).toBe('');
  });
});
