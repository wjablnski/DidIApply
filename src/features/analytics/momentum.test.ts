import { describe, expect, it } from 'vitest';

import type { Job } from '@/types/job';
import {
  DEFAULT_WINDOW_DAYS,
  countAppliedOn,
  dailySeries,
  streak,
  todayKey,
  weeklyProgress,
} from './momentum';
import type { AppOutcome, AppRecord } from './time-stats';

const WARSAW = 'Europe/Warsaw';
const NOW = Date.parse('2026-07-22T12:00:00.000Z');

let seq = 0;
function makeJob(): Job {
  seq += 1;
  return {
    id: `job-${seq}`,
    user_id: '22222222-2222-4222-8222-222222222222',
    title: 'Engineer',
    company: 'Acme',
    salary_min: null,
    salary_max: null,
    currency: null,
    work_mode: null,
    contract_type: null,
    seniority: null,
    description: null,
    status: 'applied',
    url: null,
    ghost_score: 0,
    ghost_reasons: [],
    source_url: null,
    source: 'extension',
    applied_at: null,
    status_changed_at: null,
    position: null,
    duplicate_of: null,
    duplicate_status: null,
    alternate_urls: [],
    created_at: '2026-06-01T00:00:00.000Z',
    updated_at: '2026-06-01T00:00:00.000Z',
  };
}

/** An application record applied at an explicit instant. */
function rec(
  appliedAt: string,
  opts: { outcome?: AppOutcome; responseDays?: number } = {},
): AppRecord {
  const job = makeJob();
  const outcome = opts.outcome ?? 'pending';
  return {
    jobId: job.id,
    job,
    outcome,
    appliedAt,
    responseDays: outcome === 'responded' ? (opts.responseDays ?? 3) : null,
  };
}

/** Applications on each of the given `YYYY-MM-DD` days, at midday Warsaw time. */
const onDays = (...days: string[]): AppRecord[] =>
  days.map((day) => rec(`${day}T10:00:00.000Z`));

describe('todayKey', () => {
  it('is the viewer day, not the UTC one', () => {
    // 23:30 UTC on the 15th is already the 16th in Warsaw: the evening applier
    // whose "applications today" must not read 0 (Spec 24 §2).
    const evening = Date.parse('2026-03-15T23:30:00.000Z');
    expect(todayKey(evening, 'UTC')).toBe('2026-03-15');
    expect(todayKey(evening, WARSAW)).toBe('2026-03-16');
  });
});

describe('countAppliedOn', () => {
  it('counts only applications landing on that viewer day', () => {
    const records = [
      rec('2026-07-22T08:00:00.000Z'),
      rec('2026-07-22T21:00:00.000Z'),
      rec('2026-07-21T08:00:00.000Z'),
    ];
    expect(countAppliedOn(records, '2026-07-22', WARSAW)).toBe(2);
    expect(countAppliedOn(records, '2026-07-21', WARSAW)).toBe(1);
  });

  it('re-buckets a late-evening application into the local day', () => {
    const records = [rec('2026-07-22T22:30:00.000Z')];
    expect(countAppliedOn(records, '2026-07-22', 'UTC')).toBe(1);
    expect(countAppliedOn(records, '2026-07-23', WARSAW)).toBe(1);
    expect(countAppliedOn(records, '2026-07-22', WARSAW)).toBe(0);
  });

  it('counts nothing for an empty key', () => {
    expect(countAppliedOn([rec('2026-07-22T08:00:00.000Z')], '', WARSAW)).toBe(0);
  });
});

describe('dailySeries', () => {
  it('includes every day in the window, zeros and all', () => {
    const series = dailySeries(onDays('2026-07-22'), NOW, WARSAW);
    expect(series).toHaveLength(DEFAULT_WINDOW_DAYS);
    expect(series.map((p) => p.key)).toEqual([...series.map((p) => p.key)].sort());
    expect(series[series.length - 1]).toEqual({
      key: '2026-07-22',
      applications: 1,
      responses: 0,
    });
    // The thirteen empty days are the point of the chart, not noise to drop.
    expect(series.filter((p) => p.applications === 0)).toHaveLength(13);
  });

  it('ends on today and starts `days - 1` days earlier', () => {
    const series = dailySeries([], NOW, WARSAW, 3);
    expect(series.map((p) => p.key)).toEqual(['2026-07-20', '2026-07-21', '2026-07-22']);
  });

  it('buckets a response on the day it ARRIVED, not the day it was applied for', () => {
    // Applied 10 days ago, replied after 8 days → the reply lands 2 days ago.
    const series = dailySeries(
      [rec('2026-07-12T10:00:00.000Z', { outcome: 'responded', responseDays: 8 })],
      NOW,
      WARSAW,
    );
    const applied = series.find((p) => p.key === '2026-07-12');
    const responded = series.find((p) => p.key === '2026-07-20');
    expect(applied).toMatchObject({ applications: 1, responses: 0 });
    expect(responded).toMatchObject({ applications: 0, responses: 1 });
  });

  it('counts a reply inside the window for an application sent before it', () => {
    const series = dailySeries(
      [rec('2026-05-01T10:00:00.000Z', { outcome: 'responded', responseDays: 81 })],
      NOW,
      WARSAW,
      DEFAULT_WINDOW_DAYS,
    );
    expect(series.reduce((n, p) => n + p.applications, 0)).toBe(0);
    expect(series.reduce((n, p) => n + p.responses, 0)).toBe(1);
  });

  it('drops records outside the window entirely', () => {
    const series = dailySeries(onDays('2026-01-05'), NOW, WARSAW);
    expect(series.every((p) => p.applications === 0 && p.responses === 0)).toBe(true);
  });

  it('clamps a nonsensical window to at least one day', () => {
    expect(dailySeries([], NOW, WARSAW, 0)).toHaveLength(1);
    expect(dailySeries([], NOW, WARSAW, -5)).toHaveLength(1);
  });
});

describe('streak', () => {
  it('is zero with no applications at all', () => {
    expect(streak([], NOW, WARSAW)).toEqual({ current: 0, longest: 0 });
  });

  it('counts consecutive days ending today', () => {
    const records = onDays('2026-07-20', '2026-07-21', '2026-07-22');
    expect(streak(records, NOW, WARSAW)).toEqual({ current: 3, longest: 3 });
  });

  it('keeps a run that ended YESTERDAY current — a day is not over until it is', () => {
    const records = onDays('2026-07-19', '2026-07-20', '2026-07-21');
    expect(streak(records, NOW, WARSAW).current).toBe(3);
  });

  it('breaks once a whole day has passed with nothing in it', () => {
    const records = onDays('2026-07-18', '2026-07-19', '2026-07-20');
    expect(streak(records, NOW, WARSAW)).toEqual({ current: 0, longest: 3 });
  });

  it('counts several applications on one day as one day of the streak', () => {
    const records = [
      rec('2026-07-22T08:00:00.000Z'),
      rec('2026-07-22T09:00:00.000Z'),
      rec('2026-07-22T10:00:00.000Z'),
    ];
    expect(streak(records, NOW, WARSAW)).toEqual({ current: 1, longest: 1 });
  });

  it('reports the longest historical run even when the current one is shorter', () => {
    const records = onDays(
      '2026-06-01',
      '2026-06-02',
      '2026-06-03',
      '2026-06-04',
      '2026-07-21',
      '2026-07-22',
    );
    expect(streak(records, NOW, WARSAW)).toEqual({ current: 2, longest: 4 });
  });

  it('walks a run across a DST transition as calendar days', () => {
    // Europe/Warsaw springs forward on 2026-03-29 (a 23-hour day).
    const springNow = Date.parse('2026-03-30T12:00:00.000Z');
    const records = onDays('2026-03-28', '2026-03-29', '2026-03-30');
    expect(streak(records, springNow, WARSAW)).toEqual({ current: 3, longest: 3 });
  });
});

describe('weeklyProgress', () => {
  it('counts the rolling last seven days, today included', () => {
    const records = onDays('2026-07-22', '2026-07-18', '2026-07-16', '2026-07-15');
    // 2026-07-16 is exactly six days back — inside; the 15th is seven back — outside.
    expect(weeklyProgress(records, NOW, WARSAW, 5)).toEqual({
      applications: 3,
      target: 5,
      ratio: 3 / 5,
    });
  });

  it('reports no ratio at all when no target is set', () => {
    const result = weeklyProgress(onDays('2026-07-22'), NOW, WARSAW, null);
    expect(result).toEqual({ applications: 1, target: null, ratio: null });
  });

  it('leaves the ratio uncapped when the target is beaten', () => {
    const records = onDays('2026-07-22', '2026-07-21', '2026-07-20', '2026-07-19');
    expect(weeklyProgress(records, NOW, WARSAW, 2).ratio).toBe(2);
  });

  it('never divides by a zero target', () => {
    expect(weeklyProgress(onDays('2026-07-22'), NOW, WARSAW, 0).ratio).toBeNull();
  });
});
