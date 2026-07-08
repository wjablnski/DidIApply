import { describe, expect, it } from 'vitest';

import type { Job } from '@/types/job';
import { countByStatus, groupJobsByStatus } from './board';

function makeJob(overrides: Partial<Job> & Pick<Job, 'id' | 'status' | 'created_at'>): Job {
  return {
    user_id: '22222222-2222-2222-2222-222222222222',
    title: 'Engineer',
    company: 'Acme',
    salary_min: null,
    salary_max: null,
    currency: null,
    work_mode: null,
    contract_type: null,
    description: null,
    url: null,
    ghost_score: 0,
    ghost_reasons: [],
    source_url: null,
    updated_at: '2026-07-01T00:00:00.000Z',
    ...overrides,
  } as Job;
}

describe('groupJobsByStatus', () => {
  it('always returns all six columns in board order', () => {
    const columns = groupJobsByStatus([]);
    expect(columns.map((c) => c.status)).toEqual([
      'saved',
      'applied',
      'interviewing',
      'offer',
      'rejected',
      'ghosted',
    ]);
    expect(columns.every((c) => c.jobs.length === 0)).toBe(true);
  });

  it('places jobs into the correct column', () => {
    const jobs = [
      makeJob({ id: 'a', status: 'applied', created_at: '2026-07-01T00:00:00.000Z' }),
      makeJob({ id: 'b', status: 'saved', created_at: '2026-07-02T00:00:00.000Z' }),
    ];
    const columns = groupJobsByStatus(jobs);
    const saved = columns.find((c) => c.status === 'saved')!;
    const applied = columns.find((c) => c.status === 'applied')!;
    expect(saved.jobs.map((j) => j.id)).toEqual(['b']);
    expect(applied.jobs.map((j) => j.id)).toEqual(['a']);
  });

  it('sorts each column newest-first by created_at', () => {
    const jobs = [
      makeJob({ id: 'old', status: 'saved', created_at: '2026-07-01T00:00:00.000Z' }),
      makeJob({ id: 'new', status: 'saved', created_at: '2026-07-05T00:00:00.000Z' }),
      makeJob({ id: 'mid', status: 'saved', created_at: '2026-07-03T00:00:00.000Z' }),
    ];
    const saved = groupJobsByStatus(jobs).find((c) => c.status === 'saved')!;
    expect(saved.jobs.map((j) => j.id)).toEqual(['new', 'mid', 'old']);
  });
});

describe('countByStatus', () => {
  it('counts jobs per status with zeros for empty columns', () => {
    const jobs = [
      makeJob({ id: 'a', status: 'saved', created_at: '2026-07-01T00:00:00.000Z' }),
      makeJob({ id: 'b', status: 'saved', created_at: '2026-07-02T00:00:00.000Z' }),
      makeJob({ id: 'c', status: 'offer', created_at: '2026-07-02T00:00:00.000Z' }),
    ];
    const counts = countByStatus(jobs);
    expect(counts.saved).toBe(2);
    expect(counts.offer).toBe(1);
    expect(counts.ghosted).toBe(0);
  });
});
