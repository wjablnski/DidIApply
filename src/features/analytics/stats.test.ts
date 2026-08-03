import { describe, expect, it } from 'vitest';

import type { GhostReason, Job } from '@/types/job';
import {
  atRiskPursuedCount,
  averageGhostScore,
  ghostDistribution,
  ghostInsights,
  pipelineFunnel,
  reasonCodeCount,
  salaryDisclosedCount,
  topGhostReasons,
} from './stats';

function makeJob(overrides: Partial<Job> & Pick<Job, 'id' | 'status' | 'ghost_score'>): Job {
  return {
    user_id: '22222222-2222-4222-8222-222222222222',
    title: 'Engineer',
    company: 'Acme',
    salary_min: null,
    salary_max: null,
    currency: null,
    work_mode: null,
    contract_type: null,
    description: null,
    url: null,
    ghost_reasons: [],
    source_url: null,
    created_at: '2026-07-01T00:00:00.000Z',
    updated_at: '2026-07-01T00:00:00.000Z',
    ...overrides,
  } as Job;
}

const reason = (code: string): GhostReason => ({ code, label: code, weight: 10, severity: 'low' });

describe('pipelineFunnel', () => {
  it('counts jobs per status', () => {
    const funnel = pipelineFunnel([
      makeJob({ id: 'a', status: 'saved', ghost_score: 0 }),
      makeJob({ id: 'b', status: 'applied', ghost_score: 0 }),
      makeJob({ id: 'c', status: 'applied', ghost_score: 0 }),
    ]);
    expect(funnel.saved).toBe(1);
    expect(funnel.applied).toBe(2);
    expect(funnel.ghosted).toBe(0);
  });
});

describe('ghostDistribution', () => {
  it('buckets jobs into bands by score, all bands present', () => {
    const dist = ghostDistribution([
      makeJob({ id: 'a', status: 'saved', ghost_score: 10 }), // clear
      makeJob({ id: 'b', status: 'saved', ghost_score: 45 }), // caution
      makeJob({ id: 'c', status: 'saved', ghost_score: 80 }), // high_risk
      makeJob({ id: 'd', status: 'saved', ghost_score: 29 }), // clear (boundary)
    ]);
    expect(dist).toEqual({ clear: 2, caution: 1, high_risk: 1 });
  });
});

describe('averageGhostScore', () => {
  it('returns the rounded mean', () => {
    expect(averageGhostScore([
      makeJob({ id: 'a', status: 'saved', ghost_score: 10 }),
      makeJob({ id: 'b', status: 'saved', ghost_score: 25 }),
    ])).toBe(18);
  });

  it('returns 0 for no jobs', () => {
    expect(averageGhostScore([])).toBe(0);
  });
});

describe('topGhostReasons', () => {
  it('ranks reason codes by frequency, most-common first', () => {
    const jobs = [
      makeJob({ id: 'a', status: 'saved', ghost_score: 0, ghost_reasons: [reason('stale_posting'), reason('vague_description')] }),
      makeJob({ id: 'b', status: 'saved', ghost_score: 0, ghost_reasons: [reason('stale_posting')] }),
    ];
    const top = topGhostReasons(jobs);
    expect(top[0]).toEqual({ code: 'stale_posting', label: 'stale_posting', count: 2 });
    expect(top.map((r) => r.code)).toEqual(['stale_posting', 'vague_description']);
  });

  it('respects the limit', () => {
    const jobs = [
      makeJob({
        id: 'a',
        status: 'saved',
        ghost_score: 0,
        ghost_reasons: [reason('one'), reason('two'), reason('three')],
      }),
    ];
    expect(topGhostReasons(jobs, 2)).toHaveLength(2);
  });
});

describe('atRiskPursuedCount', () => {
  it('counts high-risk postings only in active-pursuit statuses', () => {
    const jobs = [
      makeJob({ id: 'a', status: 'applied', ghost_score: 80 }), // high-risk + pursued ✓
      makeJob({ id: 'b', status: 'interviewing', ghost_score: 65 }), // high-risk + pursued ✓
      makeJob({ id: 'c', status: 'saved', ghost_score: 90 }), // high-risk but not pursued ✗
      makeJob({ id: 'd', status: 'applied', ghost_score: 40 }), // pursued but only caution ✗
      makeJob({ id: 'e', status: 'ghosted', ghost_score: 95 }), // resolved ✗
    ];
    expect(atRiskPursuedCount(jobs)).toBe(2);
  });

  it('excludes archived jobs — a prompt, not a count (Spec 30 §4.2)', () => {
    const jobs = [
      makeJob({ id: 'a', status: 'applied', ghost_score: 80 }),
      makeJob({ id: 'b', status: 'applied', ghost_score: 80, archived_at: '2026-07-15T00:00:00.000Z' }),
    ];
    expect(atRiskPursuedCount(jobs)).toBe(1);
  });
});

describe('reasonCodeCount', () => {
  it('counts jobs carrying a given reason code', () => {
    const jobs = [
      makeJob({ id: 'a', status: 'saved', ghost_score: 0, ghost_reasons: [reason('expired_posting')] }),
      makeJob({ id: 'b', status: 'saved', ghost_score: 0, ghost_reasons: [reason('stale_posting')] }),
      makeJob({ id: 'c', status: 'saved', ghost_score: 0, ghost_reasons: [reason('expired_posting'), reason('stale_posting')] }),
    ];
    expect(reasonCodeCount(jobs, 'expired_posting')).toBe(2);
    expect(reasonCodeCount(jobs, 'no_salary_disclosed')).toBe(0);
  });
});

describe('salaryDisclosedCount', () => {
  it('counts jobs with a min or max salary', () => {
    const jobs = [
      makeJob({ id: 'a', status: 'saved', ghost_score: 0, salary_min: 100 }),
      makeJob({ id: 'b', status: 'saved', ghost_score: 0, salary_max: 200 }),
      makeJob({ id: 'c', status: 'saved', ghost_score: 0 }),
    ];
    expect(salaryDisclosedCount(jobs)).toBe(2);
  });
});

describe('ghostInsights', () => {
  it('bundles the actionable counts', () => {
    const jobs = [
      makeJob({ id: 'a', status: 'applied', ghost_score: 80, salary_min: 100, ghost_reasons: [reason('expired_posting')] }),
      makeJob({ id: 'b', status: 'saved', ghost_score: 10 }),
    ];
    expect(ghostInsights(jobs)).toEqual({ atRiskPursued: 1, expired: 1, salaryDisclosed: 1, total: 2 });
  });
});
