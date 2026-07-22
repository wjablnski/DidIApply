import { describe, expect, it } from 'vitest';

import type { Job, JobStatus } from '@/types/job';
import type { JobEvent } from '@/types/timeline';
import {
  MIN_SAMPLE,
  applicationRecords,
  classifyApplication,
  median,
  pace,
  quantile,
  responseSummary,
  sliceBy,
  timeAnalytics,
  type AppOutcome,
  type AppRecord,
} from './time-stats';

const NOW = Date.parse('2026-07-22T12:00:00.000Z');
const DAY = 86_400_000;

/** An ISO instant `daysAgo` days before NOW. */
const iso = (daysAgo: number): string => new Date(NOW - daysAgo * DAY).toISOString();

/**
 * Trigger-accurate event history for one job (mirrors `record_job_event()` in
 * migration 0009): the first status is a `created`, later ones are
 * `status_changed`, and a job that starts life in `applied` also gets the
 * dedicated `applied` event the trigger writes.
 */
function history(jobId: string, path: ReadonlyArray<[JobStatus, number]>): JobEvent[] {
  const out: JobEvent[] = [];
  let idx = 0;
  const push = (
    type: JobEvent['type'],
    from: JobStatus | null,
    to: JobStatus | null,
    daysAgo: number,
  ): void => {
    out.push({
      id: `${jobId}-${String(idx++).padStart(3, '0')}`,
      job_id: jobId,
      type,
      from_status: from,
      to_status: to,
      created_at: iso(daysAgo),
    });
  };

  path.forEach(([status, daysAgo], i) => {
    if (i === 0) {
      push('created', null, status, daysAgo);
      if (status === 'applied') push('applied', null, 'applied', daysAgo);
    } else {
      push('status_changed', path[i - 1][0], status, daysAgo);
    }
  });
  return out;
}

let jobSeq = 0;
function makeJob(overrides: Partial<Job> = {}): Job {
  jobSeq += 1;
  return {
    id: `job-${jobSeq}`,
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
    created_at: iso(30),
    updated_at: iso(30),
    ...overrides,
  } as Job;
}

/** A ready-made application record, for aggregation tests that skip the event log. */
function rec(
  outcome: AppOutcome,
  opts: { responseDays?: number; appliedDaysAgo?: number; job?: Partial<Job> } = {},
): AppRecord {
  const job = makeJob(opts.job);
  return {
    jobId: job.id,
    job,
    outcome,
    appliedAt: iso(opts.appliedDaysAgo ?? 10),
    responseDays: outcome === 'responded' ? (opts.responseDays ?? 5) : null,
  };
}

// ---------------------------------------------------------------------------
// classifyApplication — the central modelling decision (Spec 14 §3)
// ---------------------------------------------------------------------------

describe('classifyApplication', () => {
  it('returns null for a job that never reached applied (excluded, not zero-days)', () => {
    // Entered straight into interviewing — a manual row with no application moment.
    const events = history('j', [['interviewing', 12]]);
    expect(classifyApplication(events)).toBeNull();
  });

  it('returns null for an empty history', () => {
    expect(classifyApplication([])).toBeNull();
  });

  it('classifies a still-applied job as pending, not as no-response', () => {
    const result = classifyApplication(history('j', [['saved', 20], ['applied', 15]]));
    expect(result).toEqual({ outcome: 'pending', appliedAt: iso(15), responseDays: null });
  });

  it('counts the interviewing move as the response, not the later offer', () => {
    const events = history('j', [
      ['saved', 30],
      ['applied', 25],
      ['interviewing', 18],
      ['offer', 12],
    ]);
    const result = classifyApplication(events);
    expect(result?.outcome).toBe('responded');
    // 25 days ago → 18 days ago is 7 days; NOT the 13 to the offer.
    expect(result?.responseDays).toBe(7);
  });

  it('counts a rejection as a response', () => {
    const events = history('j', [['applied', 20], ['rejected', 14]]);
    const result = classifyApplication(events);
    expect(result?.outcome).toBe('responded');
    expect(result?.responseDays).toBe(6);
  });

  it('counts applied → ghosted as resolved-without-response', () => {
    const result = classifyApplication(history('j', [['applied', 40], ['ghosted', 5]]));
    expect(result).toEqual({ outcome: 'no_response', appliedAt: iso(40), responseDays: null });
  });

  it('treats applied → saved as a correction, and does not double-count a later real reply', () => {
    const events = history('j', [
      ['applied', 20],
      ['saved', 19],
      ['applied', 18],
      ['interviewing', 10],
    ]);
    const result = classifyApplication(events);
    expect(result?.outcome).toBe('responded');
    // Measured from the first applied moment (20d), once — 10 days.
    expect(result?.responseDays).toBe(10);
  });

  it('uses the earliest applied moment when a job re-enters applied', () => {
    const events = history('j', [['applied', 30], ['saved', 28], ['applied', 5]]);
    const result = classifyApplication(events);
    expect(result?.outcome).toBe('pending');
    expect(result?.appliedAt).toBe(iso(30));
  });
});

// ---------------------------------------------------------------------------
// applicationRecords — join to jobs, skip orphans and non-applications
// ---------------------------------------------------------------------------

describe('applicationRecords', () => {
  it('produces one record per applied job present in the job list', () => {
    const a = makeJob({ id: 'a' });
    const b = makeJob({ id: 'b' });
    const events = [
      ...history('a', [['applied', 10], ['interviewing', 4]]),
      ...history('b', [['saved', 8], ['applied', 6]]),
    ];
    const records = applicationRecords(events, [a, b]);
    expect(records).toHaveLength(2);
    expect(records.map((r) => r.jobId).sort()).toEqual(['a', 'b']);
  });

  it('skips events whose job is not in the list (deleted, events cascaded)', () => {
    const a = makeJob({ id: 'a' });
    const events = [
      ...history('a', [['applied', 10]]),
      ...history('gone', [['applied', 9], ['offer', 2]]),
    ];
    const records = applicationRecords(events, [a]);
    expect(records).toHaveLength(1);
    expect(records[0].jobId).toBe('a');
  });

  it('skips jobs that never reached applied', () => {
    const a = makeJob({ id: 'a' });
    const records = applicationRecords(history('a', [['interviewing', 5]]), [a]);
    expect(records).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// median / quantile
// ---------------------------------------------------------------------------

describe('median', () => {
  it('is null for an empty list', () => {
    expect(median([])).toBeNull();
  });

  it('returns the single value for one sample', () => {
    expect(median([7])).toBe(7);
  });

  it('returns the middle value for an odd count', () => {
    expect(median([9, 1, 5])).toBe(5);
  });

  it('averages the two middles for an even count', () => {
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });
});

describe('quantile', () => {
  it('is null for an empty list', () => {
    expect(quantile([], 0.75)).toBeNull();
  });

  it('takes the nearest rank for p75', () => {
    // n=4, ceil(0.75*4)=3 → the 3rd smallest.
    expect(quantile([1, 2, 3, 4], 0.75)).toBe(3);
  });

  it('never rounds a rank below 1', () => {
    expect(quantile([42], 0)).toBe(42);
  });
});

// ---------------------------------------------------------------------------
// responseSummary — honest denominators, minimum samples (Spec 14 §5)
// ---------------------------------------------------------------------------

describe('responseSummary', () => {
  it('is empty and refuses every figure for an empty board', () => {
    const summary = responseSummary([]);
    expect(summary).toEqual({
      applications: 0,
      responded: 0,
      noResponse: 0,
      resolved: 0,
      pending: 0,
      responseRate: null,
      medianResponseDays: null,
      p75ResponseDays: null,
    });
  });

  it('never conflates pending with no-response, and refuses a rate with no resolved apps', () => {
    const records = Array.from({ length: 6 }, () => rec('pending'));
    const summary = responseSummary(records);
    expect(summary.applications).toBe(6);
    expect(summary.pending).toBe(6);
    expect(summary.resolved).toBe(0);
    expect(summary.noResponse).toBe(0);
    expect(summary.responseRate).toBeNull();
  });

  it('computes a rate over resolved apps once the minimum sample is met', () => {
    const records = [
      ...Array.from({ length: 3 }, () => rec('responded', { responseDays: 4 })),
      ...Array.from({ length: 2 }, () => rec('no_response')),
      rec('pending'),
    ];
    const summary = responseSummary(records);
    expect(summary.resolved).toBe(5); // 3 responded + 2 no_response, pending excluded
    expect(summary.responseRate).toBeCloseTo(3 / 5);
    expect(summary.pending).toBe(1);
  });

  it('refuses a rate below the resolved minimum', () => {
    const records = [
      ...Array.from({ length: 2 }, () => rec('responded', { responseDays: 3 })),
      ...Array.from({ length: 2 }, () => rec('no_response')),
    ];
    // 4 resolved < MIN_SAMPLE.responseRate (5)
    expect(responseSummary(records).responseRate).toBeNull();
  });

  it('shows median and p75 only once enough response-time samples exist', () => {
    const two = [
      rec('responded', { responseDays: 2 }),
      rec('responded', { responseDays: 8 }),
      rec('no_response'),
      rec('no_response'),
      rec('no_response'),
    ];
    // Only 2 response-time samples < MIN_SAMPLE.responseTime (3)
    const below = responseSummary(two);
    expect(below.responseRate).not.toBeNull();
    expect(below.medianResponseDays).toBeNull();
    expect(below.p75ResponseDays).toBeNull();

    const three = [
      rec('responded', { responseDays: 2 }),
      rec('responded', { responseDays: 6 }),
      rec('responded', { responseDays: 10 }),
      rec('no_response'),
      rec('no_response'),
    ];
    const at = responseSummary(three);
    expect(at.medianResponseDays).toBe(6);
    expect(at.p75ResponseDays).toBe(10);
  });

  it('honours a stricter rateMin passed by a slice', () => {
    const records = [
      ...Array.from({ length: 3 }, () => rec('responded', { responseDays: 4 })),
      ...Array.from({ length: 2 }, () => rec('no_response')),
    ];
    // 5 resolved meets the board default but not a bar of 6.
    expect(responseSummary(records, 6).responseRate).toBeNull();
    expect(responseSummary(records, 5).responseRate).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// pace — applications per week, floored at one week (Spec 14 §1)
// ---------------------------------------------------------------------------

describe('pace', () => {
  it('refuses a figure below the minimum sample', () => {
    const records = [rec('pending', { appliedDaysAgo: 3 }), rec('pending', { appliedDaysAgo: 2 })];
    expect(pace(records, NOW)).toEqual({ applications: 2, applicationsPerWeek: null, spanDays: 0 });
  });

  it('floors the span at one week so a day-one burst is not annualised', () => {
    // 4 applications all within the last three days.
    const records = Array.from({ length: 4 }, (_, i) => rec('pending', { appliedDaysAgo: i }));
    const result = pace(records, NOW);
    // Real span is 3 days, but the denominator floors to a week → 4 per week, not ~9.
    expect(result.applicationsPerWeek).toBeCloseTo(4);
    expect(result.spanDays).toBe(3);
  });

  it('spreads applications across the real span once it exceeds a week', () => {
    const records = [
      rec('pending', { appliedDaysAgo: 28 }),
      rec('pending', { appliedDaysAgo: 20 }),
      rec('pending', { appliedDaysAgo: 7 }),
      rec('responded', { appliedDaysAgo: 1, responseDays: 0 }),
    ];
    const result = pace(records, NOW);
    // 4 apps over a 28-day span = exactly 4 weeks → 1 per week.
    expect(result.applicationsPerWeek).toBeCloseTo(1);
    expect(result.spanDays).toBe(28);
  });
});

// ---------------------------------------------------------------------------
// sliceBy — breakdowns, null values skipped, per-slice minimum (Spec 14 §6)
// ---------------------------------------------------------------------------

describe('sliceBy', () => {
  it('groups by the dimension and skips rows with a null value', () => {
    const records = [
      rec('responded', { responseDays: 3, job: { work_mode: 'remote' } }),
      rec('no_response', { job: { work_mode: 'remote' } }),
      rec('pending', { job: { work_mode: 'hybrid' } }),
      rec('pending', { job: { work_mode: null } }), // no bucket
    ];
    const group = sliceBy(records, 'work_mode');
    expect(group.dimension).toBe('work_mode');
    expect(group.slices.map((s) => s.value)).toEqual(['remote', 'hybrid']);
    expect(group.slices[0].summary.applications).toBe(2);
  });

  it('orders slices by application count, then value', () => {
    const records = [
      rec('pending', { job: { seniority: 'junior' } }),
      rec('pending', { job: { seniority: 'senior' } }),
      rec('pending', { job: { seniority: 'senior' } }),
    ];
    const group = sliceBy(records, 'seniority');
    expect(group.slices.map((s) => s.value)).toEqual(['senior', 'junior']);
  });

  it('applies the slice minimum sample, so a thin slice shows no rate', () => {
    // 4 resolved remote apps < MIN_SAMPLE.slice (5).
    const records = [
      ...Array.from({ length: 2 }, () => rec('responded', { responseDays: 3, job: { source: 'manual' } })),
      ...Array.from({ length: 2 }, () => rec('no_response', { job: { source: 'manual' } })),
    ];
    const group = sliceBy(records, 'source');
    expect(group.slices[0].summary.resolved).toBe(4);
    expect(group.slices[0].summary.responseRate).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// timeAnalytics — the whole bundle from the raw log (Spec 14 §8 integration)
// ---------------------------------------------------------------------------

describe('timeAnalytics', () => {
  it('returns empty, figureless analytics for an empty board', () => {
    const analytics = timeAnalytics([], [], NOW);
    expect(analytics.response.applications).toBe(0);
    expect(analytics.response.responseRate).toBeNull();
    expect(analytics.pace.applicationsPerWeek).toBeNull();
    expect(analytics.slices).toHaveLength(3);
    expect(analytics.slices.every((s) => s.slices.length === 0)).toBe(true);
  });

  it('computes the full picture from a realistic event log', () => {
    const jobs = [
      makeJob({ id: 'a', work_mode: 'remote' }),
      makeJob({ id: 'b', work_mode: 'remote' }),
      makeJob({ id: 'c', work_mode: 'remote' }),
      makeJob({ id: 'd', work_mode: 'hybrid' }),
      makeJob({ id: 'e', work_mode: 'remote' }),
      makeJob({ id: 'f', work_mode: 'remote' }), // manual, no applied moment
    ];
    const events = [
      ...history('a', [['applied', 20], ['interviewing', 16]]), // responded, 4d
      ...history('b', [['applied', 22], ['rejected', 16]]), // responded, 6d
      ...history('c', [['applied', 18], ['offer', 10]]), // responded, 8d
      ...history('d', [['applied', 25], ['ghosted', 3]]), // no_response
      ...history('e', [['applied', 6]]), // pending
      ...history('f', [['interviewing', 12]]), // excluded — never applied
    ];

    const analytics = timeAnalytics(events, jobs, NOW);
    expect(analytics.response.applications).toBe(5); // f excluded
    expect(analytics.response.responded).toBe(3);
    expect(analytics.response.noResponse).toBe(1);
    expect(analytics.response.resolved).toBe(4);
    expect(analytics.response.pending).toBe(1);
    expect(analytics.response.medianResponseDays).toBe(6); // median of 4,6,8
    expect(analytics.response.p75ResponseDays).toBe(8);

    const workMode = analytics.slices.find((s) => s.dimension === 'work_mode');
    expect(workMode?.slices.map((s) => s.value)).toEqual(['remote', 'hybrid']);
  });
});

describe('MIN_SAMPLE', () => {
  it('is a stable, exported table', () => {
    expect(MIN_SAMPLE).toEqual({ responseRate: 5, responseTime: 3, pace: 3, slice: 5 });
  });
});
