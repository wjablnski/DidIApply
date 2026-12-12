import { describe, expect, it } from 'vitest';

import {
  MAX_MONTH_OPTIONS,
  currentMonthPeriod,
  filterByPeriod,
  inPeriod,
  isMonthKey,
  monthKey,
  monthLabel,
  monthOptions,
  periodUrl,
  rangePeriod,
  resolvePeriod,
  samePeriod,
  type Period,
} from './period';

const WARSAW = 'Europe/Warsaw';
// 2026-12-12T10:00:00Z
const NOW = Date.UTC(2026, 11, 12, 10);
const DECEMBER: Period = { kind: 'range', from: '2026-12', to: '2026-12' };
const ALL: Period = { kind: 'all' };

describe('monthKey', () => {
  it('buckets by the viewer month, not UTC', () => {
    // 23:30Z on 31 January is still January in UTC, but 00:30 on 1 February
    // in Warsaw.
    expect(monthKey('2026-01-31T23:30:00Z', 'UTC')).toBe('2026-01');
    expect(monthKey('2026-01-31T23:30:00Z', WARSAW)).toBe('2026-02');
  });
});

describe('isMonthKey', () => {
  it.each(['2026-01', '2026-12', '1999-09'])('accepts %s', (value) => {
    expect(isMonthKey(value)).toBe(true);
  });
  it.each(['2026-13', '2026-00', '2026-1', '26-01', '2026-01-01', '', 202601, null, undefined])(
    'rejects %s',
    (value) => {
      expect(isMonthKey(value)).toBe(false);
    },
  );
});

describe('currentMonthPeriod', () => {
  it('is a one-month range at the viewer month', () => {
    expect(currentMonthPeriod(NOW, WARSAW)).toEqual(DECEMBER);
  });
  it('uses the viewer zone at a month boundary', () => {
    const edge = Date.UTC(2026, 10, 30, 23, 30); // 30 Nov 23:30Z = 1 Dec 00:30 Warsaw
    expect(currentMonthPeriod(edge, 'UTC')).toEqual({ kind: 'range', from: '2026-11', to: '2026-11' });
    expect(currentMonthPeriod(edge, WARSAW)).toEqual(DECEMBER);
  });
});

describe('resolvePeriod', () => {
  it('defaults to the current month with no params', () => {
    expect(resolvePeriod({}, NOW, WARSAW)).toEqual(DECEMBER);
  });
  it('reads period=all', () => {
    expect(resolvePeriod({ period: 'all' }, NOW, WARSAW)).toEqual(ALL);
    expect(resolvePeriod({ period: ['all', 'x'] }, NOW, WARSAW)).toEqual(ALL);
  });
  it('reads a from/to range', () => {
    expect(resolvePeriod({ from: '2026-09', to: '2026-11' }, NOW, WARSAW)).toEqual({
      kind: 'range',
      from: '2026-09',
      to: '2026-11',
    });
  });
  it('swaps a reversed range', () => {
    expect(resolvePeriod({ from: '2026-11', to: '2026-09' }, NOW, WARSAW)).toEqual({
      kind: 'range',
      from: '2026-09',
      to: '2026-11',
    });
  });
  it('uses a single valid bound as a one-month range', () => {
    expect(resolvePeriod({ from: '2026-03', to: 'nope' }, NOW, WARSAW)).toEqual({
      kind: 'range',
      from: '2026-03',
      to: '2026-03',
    });
    expect(resolvePeriod({ to: '2026-04' }, NOW, WARSAW)).toEqual({
      kind: 'range',
      from: '2026-04',
      to: '2026-04',
    });
  });
  it('takes the first of repeated values', () => {
    expect(resolvePeriod({ from: ['2026-01', '2026-05'], to: ['2026-02'] }, NOW, WARSAW)).toEqual({
      kind: 'range',
      from: '2026-01',
      to: '2026-02',
    });
  });
  it.each([
    { period: 'everything' },
    { from: '<script>', to: "'; drop table jobs;--" },
    { from: 42, to: {} },
    { from: '2026-13', to: '2026-00' },
  ])('never throws on hostile input %j and falls back to the current month', (params) => {
    expect(resolvePeriod(params, NOW, WARSAW)).toEqual(DECEMBER);
  });
});

describe('samePeriod', () => {
  it('compares kinds and bounds', () => {
    expect(samePeriod(ALL, ALL)).toBe(true);
    expect(samePeriod(ALL, DECEMBER)).toBe(false);
    expect(samePeriod(DECEMBER, { ...DECEMBER })).toBe(true);
    expect(samePeriod(DECEMBER, { kind: 'range', from: '2026-11', to: '2026-12' })).toBe(false);
  });
});

describe('periodUrl', () => {
  it('drops the params for the default period', () => {
    expect(periodUrl('/dashboard?from=2026-01&to=2026-02&tab=analytics', DECEMBER, DECEMBER)).toBe(
      '/dashboard?tab=analytics',
    );
  });
  it('writes period=all and clears a range', () => {
    expect(periodUrl('/dashboard?from=2026-01&to=2026-02', ALL, DECEMBER)).toBe(
      '/dashboard?period=all',
    );
  });
  it('writes a range, keeping other params and the fragment', () => {
    expect(
      periodUrl(
        '/dashboard?job=abc&period=all#x',
        { kind: 'range', from: '2026-09', to: '2026-11' },
        DECEMBER,
      ),
    ).toBe('/dashboard?job=abc&from=2026-09&to=2026-11#x');
  });
});

describe('inPeriod / filterByPeriod', () => {
  const saved = { applied_at: null };
  const nov = { applied_at: '2026-11-15T12:00:00Z' };
  const dec = { applied_at: '2026-12-03T12:00:00Z' };
  // 30 Nov 23:30Z is already December in Warsaw.
  const edge = { applied_at: '2026-11-30T23:30:00Z' };

  it('always shows a job never applied to', () => {
    expect(inPeriod(saved, DECEMBER, WARSAW)).toBe(true);
    expect(inPeriod(saved, { kind: 'range', from: '2020-01', to: '2020-01' }, WARSAW)).toBe(true);
  });
  it('filters applied jobs by the viewer month, inclusive', () => {
    expect(inPeriod(dec, DECEMBER, WARSAW)).toBe(true);
    expect(inPeriod(nov, DECEMBER, WARSAW)).toBe(false);
    expect(inPeriod(nov, { kind: 'range', from: '2026-11', to: '2026-12' }, WARSAW)).toBe(true);
    expect(inPeriod(edge, DECEMBER, WARSAW)).toBe(true);
    expect(inPeriod(edge, DECEMBER, 'UTC')).toBe(false);
  });
  it('shows everything for all', () => {
    const jobs = [saved, nov, dec];
    expect(filterByPeriod(jobs, ALL, WARSAW)).toBe(jobs);
    expect(filterByPeriod(jobs, DECEMBER, WARSAW)).toEqual([saved, dec]);
  });
});

describe('monthOptions', () => {
  it('lists the current month when there is no history', () => {
    expect(monthOptions([], DECEMBER, NOW, WARSAW)).toEqual(['2026-12']);
  });
  it('spans from the earliest application to now, newest first', () => {
    const jobs = [{ applied_at: '2026-10-02T12:00:00Z' }, { applied_at: null }];
    expect(monthOptions(jobs, DECEMBER, NOW, WARSAW)).toEqual(['2026-12', '2026-11', '2026-10']);
  });
  it('crosses a year boundary', () => {
    const jobs = [{ applied_at: '2025-11-20T12:00:00Z' }];
    expect(monthOptions(jobs, ALL, Date.UTC(2026, 0, 10), WARSAW)).toEqual([
      '2026-01',
      '2025-12',
      '2025-11',
    ]);
  });
  it('includes the bounds of a period outside the history', () => {
    const future: Period = { kind: 'range', from: '2027-02', to: '2027-02' };
    expect(monthOptions([], future, NOW, WARSAW)).toEqual(['2027-02', '2027-01', '2026-12']);
  });
  it('caps a pathological span', () => {
    const jobs = [{ applied_at: '1970-01-01T00:00:00Z' }];
    const options = monthOptions(jobs, ALL, NOW, WARSAW);
    expect(options).toHaveLength(MAX_MONTH_OPTIONS);
    expect(options[0]).toBe('2026-12');
  });
});

describe('monthLabel', () => {
  it('names the month in the locale', () => {
    expect(monthLabel('2026-12', 'en')).toBe('December 2026');
    expect(monthLabel('2026-01', 'pl')).toMatch(/2026/);
    expect(monthLabel('2026-01', 'pl').toLowerCase()).toContain('stycze');
  });
});

describe('rangePeriod', () => {
  it('orders the bounds', () => {
    expect(rangePeriod('2026-05', '2026-02')).toEqual({ kind: 'range', from: '2026-02', to: '2026-05' });
    expect(rangePeriod('2026-02', '2026-05')).toEqual({ kind: 'range', from: '2026-02', to: '2026-05' });
  });
});
