import { describe, expect, it } from 'vitest';

import {
  currentMonthPeriod,
  dateToDayKey,
  dayKeyToDate,
  calendarDayLabel,
  dayLabel,
  filterByPeriod,
  historySpan,
  inPeriod,
  isDayKey,
  periodUrl,
  rangePeriod,
  resolvePeriod,
  samePeriod,
  withEnd,
  withStart,
  type Period,
} from './period';

const WARSAW = 'Europe/Warsaw';
// 2026-12-12T10:00:00Z
const NOW = Date.UTC(2026, 11, 12, 10);
const DECEMBER: Period = { kind: 'range', from: '2026-12-01', to: '2026-12-31' };
const ALL: Period = { kind: 'all' };

describe('isDayKey', () => {
  it.each(['2026-01-01', '2026-12-31', '2028-02-29'])('accepts %s', (value) => {
    expect(isDayKey(value)).toBe(true);
  });
  it.each([
    '2026-02-29', // not a leap year
    '2026-02-31',
    '2026-13-01',
    '2026-00-10',
    '2026-1-1',
    '2026-12',
    '2026-12-01T00:00',
    '',
    20261201,
    null,
    undefined,
  ])('rejects %s', (value) => {
    expect(isDayKey(value)).toBe(false);
  });
});

describe('currentMonthPeriod', () => {
  it('spans the 1st to the last day of the viewer month', () => {
    expect(currentMonthPeriod(NOW, WARSAW)).toEqual(DECEMBER);
  });
  it('knows month lengths, including February in a leap year', () => {
    expect(currentMonthPeriod(Date.UTC(2026, 1, 10), 'UTC')).toEqual({
      kind: 'range',
      from: '2026-02-01',
      to: '2026-02-28',
    });
    expect(currentMonthPeriod(Date.UTC(2028, 1, 10), 'UTC')).toEqual({
      kind: 'range',
      from: '2028-02-01',
      to: '2028-02-29',
    });
  });
  it('uses the viewer zone at a month boundary', () => {
    const edge = Date.UTC(2026, 10, 30, 23, 30); // 30 Nov 23:30Z = 1 Dec 00:30 Warsaw
    expect(currentMonthPeriod(edge, 'UTC')).toEqual({
      kind: 'range',
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(currentMonthPeriod(edge, WARSAW)).toEqual(DECEMBER);
  });
});

describe('rangePeriod', () => {
  it('orders the bounds', () => {
    const expected = { kind: 'range', from: '2026-02-03', to: '2026-05-01' };
    expect(rangePeriod('2026-05-01', '2026-02-03')).toEqual(expected);
    expect(rangePeriod('2026-02-03', '2026-05-01')).toEqual(expected);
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
  it('reads a from/to range and swaps a reversed one', () => {
    const expected = { kind: 'range', from: '2026-09-15', to: '2026-11-02' };
    expect(resolvePeriod({ from: '2026-09-15', to: '2026-11-02' }, NOW, WARSAW)).toEqual(expected);
    expect(resolvePeriod({ from: '2026-11-02', to: '2026-09-15' }, NOW, WARSAW)).toEqual(expected);
  });
  it('uses a single valid bound as a one-day range', () => {
    expect(resolvePeriod({ from: '2026-03-04', to: 'nope' }, NOW, WARSAW)).toEqual({
      kind: 'range',
      from: '2026-03-04',
      to: '2026-03-04',
    });
    expect(resolvePeriod({ to: '2026-04-05' }, NOW, WARSAW)).toEqual({
      kind: 'range',
      from: '2026-04-05',
      to: '2026-04-05',
    });
  });
  it('takes the first of repeated values', () => {
    expect(
      resolvePeriod({ from: ['2026-01-01', '2026-05-01'], to: ['2026-02-01'] }, NOW, WARSAW),
    ).toEqual({ kind: 'range', from: '2026-01-01', to: '2026-02-01' });
  });
  it.each([
    { period: 'everything' },
    { from: '<script>', to: "'; drop table jobs;--" },
    { from: 42, to: {} },
    { from: '2026-02-31', to: '2026-13-01' },
  ])('never throws on hostile input %j and falls back to the current month', (params) => {
    expect(resolvePeriod(params, NOW, WARSAW)).toEqual(DECEMBER);
  });
});

describe('samePeriod', () => {
  it('compares kinds and bounds', () => {
    expect(samePeriod(ALL, ALL)).toBe(true);
    expect(samePeriod(ALL, DECEMBER)).toBe(false);
    expect(samePeriod(DECEMBER, { ...DECEMBER })).toBe(true);
    expect(samePeriod(DECEMBER, { kind: 'range', from: '2026-12-02', to: '2026-12-31' })).toBe(
      false,
    );
  });
});

describe('periodUrl', () => {
  it('drops the params for the default period', () => {
    expect(
      periodUrl('/dashboard?from=2026-01-01&to=2026-02-01&tab=analytics', DECEMBER, DECEMBER),
    ).toBe('/dashboard?tab=analytics');
  });
  it('writes period=all and clears a range', () => {
    expect(periodUrl('/dashboard?from=2026-01-01&to=2026-02-01', ALL, DECEMBER)).toBe(
      '/dashboard?period=all',
    );
  });
  it('writes a range, keeping other params and the fragment', () => {
    expect(
      periodUrl(
        '/dashboard?job=abc&period=all#x',
        { kind: 'range', from: '2026-09-15', to: '2026-11-02' },
        DECEMBER,
      ),
    ).toBe('/dashboard?job=abc&from=2026-09-15&to=2026-11-02#x');
  });
});

describe('inPeriod / filterByPeriod', () => {
  const saved = { applied_at: null };
  const nov = { applied_at: '2026-11-15T12:00:00Z' };
  const dec = { applied_at: '2026-12-03T12:00:00Z' };
  // 30 Nov 23:30Z is already 1 December in Warsaw.
  const edge = { applied_at: '2026-11-30T23:30:00Z' };

  it('always shows a job never applied to', () => {
    expect(inPeriod(saved, DECEMBER, WARSAW)).toBe(true);
    expect(inPeriod(saved, { kind: 'range', from: '2020-01-01', to: '2020-01-01' }, WARSAW)).toBe(
      true,
    );
  });
  it('filters applied jobs by the viewer day, both bounds inclusive', () => {
    expect(inPeriod(dec, DECEMBER, WARSAW)).toBe(true);
    expect(inPeriod(nov, DECEMBER, WARSAW)).toBe(false);
    expect(inPeriod(dec, { kind: 'range', from: '2026-12-03', to: '2026-12-03' }, WARSAW)).toBe(
      true,
    );
    expect(inPeriod(dec, { kind: 'range', from: '2026-12-04', to: '2026-12-31' }, WARSAW)).toBe(
      false,
    );
    expect(inPeriod(edge, DECEMBER, WARSAW)).toBe(true);
    expect(inPeriod(edge, DECEMBER, 'UTC')).toBe(false);
  });
  it('shows everything for all', () => {
    const jobs = [saved, nov, dec];
    expect(filterByPeriod(jobs, ALL, WARSAW)).toBe(jobs);
    expect(filterByPeriod(jobs, DECEMBER, WARSAW)).toEqual([saved, dec]);
  });
});

describe('historySpan', () => {
  it('is today to today with no applications', () => {
    expect(historySpan([{ applied_at: null }], NOW, WARSAW)).toEqual({
      from: '2026-12-12',
      to: '2026-12-12',
    });
  });
  it('starts at the earliest application day', () => {
    const jobs = [
      { applied_at: '2026-12-01T12:00:00Z' },
      { applied_at: '2026-10-02T12:00:00Z' },
      { applied_at: null },
    ];
    expect(historySpan(jobs, NOW, WARSAW)).toEqual({ from: '2026-10-02', to: '2026-12-12' });
  });
});

describe('calendar conversions', () => {
  it('round-trips a day key through a calendar date', () => {
    for (const key of ['2026-01-01', '2026-02-28', '2028-02-29', '2026-12-31']) {
      expect(dateToDayKey(dayKeyToDate(key))).toBe(key);
    }
  });
  it('reads the local calendar day of a picked date', () => {
    expect(dateToDayKey(new Date(2026, 10, 3, 23, 59))).toBe('2026-11-03');
  });
});

describe('dayLabel', () => {
  it('formats the day in the locale', () => {
    expect(dayLabel('2026-12-01', 'en')).toBe('Dec 1, 2026');
    expect(dayLabel('2026-12-01', 'pl')).toMatch(/^1 gru 2026/);
  });
});

describe('calendarDayLabel', () => {
  const words = { today: 'Today', selected: 'selected' };
  const day = new Date(2026, 10, 29);

  it('names the day with its bare number, so the visible digit is a word of the name', () => {
    const label = calendarDayLabel(day, 'en', {}, words);
    expect(label).toBe('Sunday, November 29, 2026');
    expect(label).not.toMatch(/29th/);
    expect(calendarDayLabel(day, 'pl', {}, words)).toMatch(/\b29 listopada 2026/);
  });

  it('adds today first and selected last, in the words given', () => {
    expect(calendarDayLabel(day, 'en', { today: true, selected: true }, words)).toBe(
      'Today, Sunday, November 29, 2026, selected',
    );
    expect(
      calendarDayLabel(day, 'pl', { selected: true }, { today: 'Dziś', selected: 'wybrany' }),
    ).toMatch(/, wybrany$/);
  });
});

describe('withStart / withEnd', () => {
  const bounds = { from: '2026-12-01', to: '2026-12-31' };

  it('changes only the start when it stays before the end', () => {
    expect(withStart(bounds, '2009-03-15')).toEqual({
      kind: 'range',
      from: '2009-03-15',
      to: '2026-12-31',
    });
  });
  it('changes only the end when it stays after the start', () => {
    expect(withEnd({ from: '2009-03-15', to: '2026-12-31' }, '2026-06-30')).toEqual({
      kind: 'range',
      from: '2009-03-15',
      to: '2026-06-30',
    });
  });
  it('moves the end to a start picked after it', () => {
    expect(withStart(bounds, '2027-02-10')).toEqual({
      kind: 'range',
      from: '2027-02-10',
      to: '2027-02-10',
    });
  });
  it('moves the start to an end picked before it', () => {
    expect(withEnd(bounds, '2025-05-05')).toEqual({
      kind: 'range',
      from: '2025-05-05',
      to: '2025-05-05',
    });
  });
  it('allows a one-day range', () => {
    expect(withStart(bounds, '2026-12-31')).toEqual({
      kind: 'range',
      from: '2026-12-31',
      to: '2026-12-31',
    });
  });
});
