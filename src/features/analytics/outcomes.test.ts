import { describe, expect, it } from 'vitest';

import type { Job, JobStatus } from '@/types/job';
import type { JobEvent } from '@/types/timeline';
import { RESPONSE_BUCKETS, reachFunnel, responseTimeHistogram } from './outcomes';
import { MIN_SAMPLE, type AppOutcome, type AppRecord } from './time-stats';

const NOW = Date.parse('2026-07-22T12:00:00.000Z');
const DAY = 86_400_000;
const iso = (daysAgo: number): string => new Date(NOW - daysAgo * DAY).toISOString();

let seq = 0;
function makeJob(id: string): Job {
  seq += 1;
  return {
    id,
    user_id: '22222222-2222-4222-8222-222222222222',
    title: `Engineer ${seq}`,
    company: 'Acme',
    company_key: null,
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
    next_action_at: null,
    archived_at: null,
    created_at: iso(30),
    updated_at: iso(30),
  };
}

/** Trigger-accurate history for one job (mirrors `record_job_event()`, 0009). */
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

function rec(outcome: AppOutcome, responseDays?: number): AppRecord {
  const job = makeJob(`job-${seq + 1}`);
  return {
    jobId: job.id,
    job,
    outcome,
    appliedAt: iso(20),
    responseDays: outcome === 'responded' ? (responseDays ?? 5) : null,
  };
}

// ---------------------------------------------------------------------------
// reachFunnel (Spec 24 §3.4)
// ---------------------------------------------------------------------------

describe('reachFunnel', () => {
  it('is empty with no history', () => {
    expect(reachFunnel([], [])).toEqual({
      applied: 0,
      interviewed: 0,
      offered: 0,
      toInterview: null,
      toOffer: null,
    });
  });

  it('counts a job that PASSED THROUGH interviewing and was rejected as interviewed', () => {
    // The whole reason this is not `pipelineFunnel`: by current lane this user
    // interviewed zero times, which is both false and the most discouraging
    // possible reading of their history.
    const events = history('j1', [
      ['saved', 40],
      ['applied', 35],
      ['interviewing', 25],
      ['rejected', 20],
    ]);
    const funnel = reachFunnel(events, [makeJob('j1')]);
    expect(funnel.applied).toBe(1);
    expect(funnel.interviewed).toBe(1);
    expect(funnel.offered).toBe(0);
  });

  it('counts an offer reached without an interview stage', () => {
    const events = history('j1', [['applied', 30], ['offer', 20]]);
    const funnel = reachFunnel(events, [makeJob('j1')]);
    expect(funnel).toMatchObject({ applied: 1, interviewed: 0, offered: 1 });
  });

  it('counts each job once however many times it re-entered a stage', () => {
    const events = history('j1', [
      ['applied', 40],
      ['interviewing', 30],
      ['applied', 25],
      ['interviewing', 20],
    ]);
    expect(reachFunnel(events, [makeJob('j1')]).interviewed).toBe(1);
  });

  it('ignores events for jobs that were never applications', () => {
    // Entered straight into interviewing — never an application, so it is not in
    // the denominator and must not be in the numerator either.
    const events = [...history('j1', [['interviewing', 20]]), ...history('j2', [['applied', 20]])];
    const funnel = reachFunnel(events, [makeJob('j1'), makeJob('j2')]);
    expect(funnel).toMatchObject({ applied: 1, interviewed: 0 });
  });

  it('withholds both rates below the minimum sample', () => {
    const events = history('j1', [['applied', 30], ['interviewing', 20]]);
    const funnel = reachFunnel(events, [makeJob('j1')]);
    expect(funnel.toInterview).toBeNull();
    expect(funnel.toOffer).toBeNull();
  });

  it('reports rates once each denominator clears its own bar', () => {
    const jobs: Job[] = [];
    const events: JobEvent[] = [];
    // Five applications, all of which interviewed; one of those five offered.
    for (let i = 0; i < MIN_SAMPLE.responseRate; i += 1) {
      const id = `k${i}`;
      jobs.push(makeJob(id));
      events.push(
        ...history(
          id,
          i === 0
            ? [['applied', 30], ['interviewing', 20], ['offer', 10]]
            : [['applied', 30], ['interviewing', 20]],
        ),
      );
    }
    const funnel = reachFunnel(events, jobs);
    expect(funnel).toMatchObject({ applied: 5, interviewed: 5, offered: 1 });
    expect(funnel.toInterview).toBe(1);
    expect(funnel.toOffer).toBe(1 / 5);
  });
});

// ---------------------------------------------------------------------------
// responseTimeHistogram (Spec 24 §3.5)
// ---------------------------------------------------------------------------

describe('RESPONSE_BUCKETS', () => {
  it('covers every whole day from 0 upward without a gap or an overlap', () => {
    for (let days = 0; days <= 60; days += 1) {
      const matches = RESPONSE_BUCKETS.filter(
        (b) => days >= b.min && (b.max === null || days <= b.max),
      );
      expect(matches).toHaveLength(1);
    }
  });

  it('ends open so a two-month wait is still counted', () => {
    expect(RESPONSE_BUCKETS[RESPONSE_BUCKETS.length - 1]).toMatchObject({ key: '31+', max: null });
  });
});

describe('responseTimeHistogram', () => {
  it('returns every bucket at zero for no responses', () => {
    const shape = responseTimeHistogram([]);
    expect(shape.samples).toBe(0);
    expect(shape.enough).toBe(false);
    expect(shape.buckets.map((b) => b.count)).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('floors a fractional wait rather than rounding it up', () => {
    // 1.9 days is a reply on day one; rounding would report a wait that never
    // happened.
    const shape = responseTimeHistogram([rec('responded', 1.9)]);
    expect(shape.buckets.find((b) => b.key === '0-1')?.count).toBe(1);
    expect(shape.buckets.find((b) => b.key === '2-3')?.count).toBe(0);
  });

  it('places each wait in its bucket', () => {
    const shape = responseTimeHistogram([
      rec('responded', 0),
      rec('responded', 3),
      rec('responded', 7),
      rec('responded', 14),
      rec('responded', 30),
      rec('responded', 120),
    ]);
    expect(shape.buckets.map((b) => b.count)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(shape.samples).toBe(6);
  });

  it('ignores pending and no-response records', () => {
    const shape = responseTimeHistogram([rec('pending'), rec('no_response'), rec('responded', 2)]);
    expect(shape.samples).toBe(1);
  });

  it('will not draw below the minimum sample', () => {
    const few = Array.from({ length: MIN_SAMPLE.responseTime - 1 }, () => rec('responded', 2));
    expect(responseTimeHistogram(few).enough).toBe(false);
    expect(responseTimeHistogram([...few, rec('responded', 2)]).enough).toBe(true);
  });

  it('treats a negative wait (a clock skew) as day zero rather than dropping it', () => {
    const shape = responseTimeHistogram([rec('responded', -0.5)]);
    expect(shape.samples).toBe(1);
    expect(shape.buckets[0].count).toBe(1);
  });
});
