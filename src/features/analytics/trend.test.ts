import { describe, expect, it } from 'vitest';

import { MIN_SAMPLE, type AppOutcome, type AppRecord } from './time-stats';
import {
  DEFAULT_TREND_RANGE,
  MIN_TREND_BUCKETS,
  PROJECTION_BUCKETS,
  TREND_RANGES,
  axisTick,
  trendSeries,
} from './trend';

const NOW = Date.parse('2026-07-22T12:00:00.000Z');
const DAY = 86_400_000;
const UTC = 'UTC';

let seq = 0;
function rec(daysAgo: number, outcome: AppOutcome = 'pending', responseDays?: number): AppRecord {
  seq += 1;
  return {
    jobId: `job-${seq}`,
    // `trend.ts` reads only these three fields; the job itself is irrelevant to it.
    job: null as never,
    outcome,
    appliedAt: new Date(NOW - daysAgo * DAY).toISOString(),
    responseDays: outcome === 'responded' ? (responseDays ?? 2) : null,
  };
}

/** n applications on the same day. */
const on = (daysAgo: number, count: number): AppRecord[] =>
  Array.from({ length: count }, () => rec(daysAgo));

describe('axisTick — every bucket keeps a tick (Spec 24 §5.2)', () => {
  it('shortens a day label to the day number', () => {
    expect(axisTick('07-22')).toBe('22');
    expect(axisTick('07-05')).toBe('5');
  });

  it('keeps the month on the day it turns over', () => {
    expect(axisTick('08-01')).toBe('08-01');
  });

  it('shortens a month label to the month number, keeping the year each January', () => {
    expect(axisTick('2026-07')).toBe('7');
    expect(axisTick('2026-01')).toBe('2026-01');
  });

  it('leaves anything else alone', () => {
    expect(axisTick('')).toBe('');
    expect(axisTick('2026-07-22')).toBe('2026-07-22');
  });

  it('is never wider than the label it replaces', () => {
    const series = trendSeries([rec(0)], NOW, UTC, '30d');
    for (const point of series.points) {
      expect(axisTick(point.label).length).toBeLessThanOrEqual(point.label.length);
    }
  });
});

describe('trendSeries — ranges and bucketing (Spec 24 §3.7)', () => {
  it('draws one point per day over a 7-day range, oldest first, zeros present', () => {
    const series = trendSeries([rec(0), rec(3)], NOW, UTC, '7d');
    expect(series.bucket).toBe('day');
    expect(series.points.filter((p) => !p.future)).toHaveLength(7);
    expect(series.points[0].key).toBe('2026-07-16');
    expect(series.points[6].key).toBe('2026-07-22');
    expect(series.points.filter((p) => !p.future).map((p) => p.applications)).toEqual([
      0, 0, 0, 1, 0, 0, 1,
    ]);
  });

  it('switches to weekly buckets past a month and to months past half a year', () => {
    expect(trendSeries([], NOW, UTC, '30d').bucket).toBe('day');
    expect(trendSeries([], NOW, UTC, '90d').bucket).toBe('week');
    expect(trendSeries([], NOW, UTC, '365d').bucket).toBe('month');
  });

  it('ends the weekly buckets on today rather than on a locale week start', () => {
    const series = trendSeries([], NOW, UTC, '90d');
    const history = series.points.filter((p) => !p.future);
    // The last bucket is the seven days ending today — the week the user is in.
    expect(history[history.length - 1].key).toBe('2026-07-16');
  });

  it('buckets a week by the seven days ending today', () => {
    // 0 and 6 days ago are the current week; 7 days ago is the previous one.
    const series = trendSeries([rec(0), rec(6), rec(7)], NOW, UTC, '90d');
    const history = series.points.filter((p) => !p.future);
    expect(history[history.length - 1].applications).toBe(2);
    expect(history[history.length - 2].applications).toBe(1);
  });

  it('buckets by calendar month over a year', () => {
    const series = trendSeries([rec(0), rec(40)], NOW, UTC, '365d');
    const history = series.points.filter((p) => !p.future);
    expect(history[history.length - 1].key).toBe('2026-07');
    expect(history[history.length - 1].applications).toBe(1);
    expect(history.find((p) => p.key === '2026-06')?.applications).toBe(1);
  });

  it('starts `all` at the earliest application', () => {
    const series = trendSeries([rec(9), rec(2)], NOW, UTC, 'all');
    expect(series.points[0].key).toBe('2026-07-13');
  });

  it('falls back to the default window for `all` with no applications', () => {
    const series = trendSeries([], NOW, UTC, 'all');
    expect(series.points).toHaveLength(30);
    expect(series.points[0].key).toBe('2026-06-23');
  });

  it('counts a response on the day it ARRIVED, not the day the application went out', () => {
    // Applied 6 days ago, replied 4 days later ⇒ the reply lands 2 days ago.
    const series = trendSeries([rec(6, 'responded', 4)], NOW, UTC, '7d');
    const byKey = Object.fromEntries(series.points.map((p) => [p.key, p]));
    expect(byKey['2026-07-16'].applications).toBe(1);
    expect(byKey['2026-07-16'].responses).toBe(0);
    expect(byKey['2026-07-20'].responses).toBe(1);
  });

  it('ignores applications outside the range', () => {
    const series = trendSeries([rec(100), rec(1)], NOW, UTC, '7d');
    expect(series.totals.applications).toBe(1);
  });

  it('exposes every advertised range', () => {
    expect(TREND_RANGES).toContain(DEFAULT_TREND_RANGE);
    for (const range of TREND_RANGES) {
      expect(trendSeries([], NOW, UTC, range).range).toBe(range);
    }
  });
});

describe('trendSeries — the fit (Spec 24 §3.7)', () => {
  it('withholds the line below the minimum sample and says which bar was missed', () => {
    const series = trendSeries(on(5, MIN_SAMPLE.pace - 1), NOW, UTC, '30d');
    expect(series.fit).toBeNull();
    expect(series.withheld).toBe('sample');
    expect(series.points.every((p) => p.trend === null)).toBe(true);
  });

  it('withholds the line when there are too few complete buckets', () => {
    // A young account: `all` starts two days ago, so there are three daily
    // buckets and only two of them are complete.
    const series = trendSeries([...on(2, 4), ...on(0, 2)], NOW, UTC, 'all');
    const history = series.points.filter((p) => !p.future);
    expect(history.length - 1).toBeLessThan(MIN_TREND_BUCKETS);
    expect(series.withheld).toBe('buckets');
    expect(series.fit).toBeNull();
  });

  it('does not let the in-progress trailing bucket drag the slope down', () => {
    // Six complete days of two applications each, and today (still running) at
    // zero. Fitted through the complete days the slope is flat, not falling.
    const records = [1, 2, 3, 4, 5, 6].flatMap((d) => on(d, 2));
    const series = trendSeries(records, NOW, UTC, '7d');
    expect(series.fit?.slope).toBeCloseTo(0, 10);
    expect(series.points[series.points.length - 1].projected).toBe(2);
  });

  it('fits a rising line and projects it forward', () => {
    // 0,1,2,3,4,5 applications on the six complete days.
    const records = [6, 5, 4, 3, 2, 1].flatMap((d, i) => on(d, i));
    const series = trendSeries(records, NOW, UTC, '7d');
    expect(series.fit?.slope).toBeCloseTo(1, 10);
    const future = series.points.filter((p) => p.future);
    expect(future).toHaveLength(PROJECTION_BUCKETS);
    expect(future.map((p) => p.projected)).toEqual([7, 8, 9]);
    expect(future.every((p) => p.applications === null && p.responses === null)).toBe(true);
  });

  it('joins the dashed line to the solid one at the last history point', () => {
    const records = [6, 5, 4, 3, 2, 1].flatMap((d, i) => on(d, i));
    const series = trendSeries(records, NOW, UTC, '7d');
    const history = series.points.filter((p) => !p.future);
    const last = history[history.length - 1];
    expect(last.projected).not.toBeNull();
    expect(last.projected).toBe(last.trend);
    expect(history.slice(0, -1).every((p) => p.projected === null)).toBe(true);
  });

  it('clamps a falling projection at zero rather than forecasting negative applications', () => {
    // 5,4,3,2,1,0 — extended three buckets, a straight line goes below zero.
    const records = [6, 5, 4, 3, 2, 1].flatMap((d, i) => on(d, 5 - i));
    const series = trendSeries(records, NOW, UTC, '7d');
    expect(series.fit?.slope).toBeLessThan(0);
    expect(series.points.filter((p) => p.future).every((p) => (p.projected ?? -1) >= 0)).toBe(true);
    expect(series.points[series.points.length - 1].projected).toBe(0);
  });

  it('never projects when no line was fitted', () => {
    const series = trendSeries(on(5, MIN_SAMPLE.pace - 1), NOW, UTC, '30d');
    expect(series.points.some((p) => p.future)).toBe(false);
  });

  it('totals both series over the range', () => {
    const series = trendSeries(
      [rec(1, 'responded', 1), rec(2), rec(3, 'responded', 0)],
      NOW,
      UTC,
      '30d',
    );
    expect(series.totals).toEqual({ applications: 3, responses: 2 });
  });
});

describe('trendSeries — the viewer’s day (Spec 24 §2.2)', () => {
  it('buckets an application on the viewer’s calendar day, not the host’s', () => {
    // 00:30 on the 23rd in Warsaw is still the 22nd in UTC. Both series count
    // the application — on different days, each correct for its viewer.
    const now = Date.parse('2026-07-22T22:30:00.000Z');
    const applied: AppRecord = { ...rec(0), appliedAt: '2026-07-22T22:30:00.000Z' };

    const warsaw = trendSeries([applied], now, 'Europe/Warsaw', '7d');
    const warsawLast = warsaw.points[warsaw.points.length - 1];
    expect(warsawLast.key).toBe('2026-07-23');
    expect(warsawLast.applications).toBe(1);

    const utc = trendSeries([applied], now, UTC, '7d');
    const utcLast = utc.points[utc.points.length - 1];
    expect(utcLast.key).toBe('2026-07-22');
    expect(utcLast.applications).toBe(1);
  });
});
