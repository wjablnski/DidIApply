import { describe, expect, it } from 'vitest';

import { jobFromRow, jobsFromRows } from './row';

const baseRow = {
  id: '11111111-1111-4111-8111-111111111111',
  user_id: '22222222-2222-4222-8222-222222222222',
  title: 'Engineer',
  company: 'Acme',
  salary_min: '100000.00', // numeric arrives as a string from supabase-js
  salary_max: '160000.00',
  currency: 'USD',
  work_mode: 'remote',
  contract_type: 'full_time',
  description: 'Build things',
  status: 'saved',
  url: 'https://acme.example/jobs/1',
  ghost_score: '42',
  ghost_reasons: [{ code: 'stale_posting', label: 'Old', weight: 20, severity: 'medium' }],
  source_url: 'https://board.example/x',
  created_at: '2026-07-01T00:00:00.000Z',
  updated_at: '2026-07-02T00:00:00.000Z',
};

describe('jobFromRow', () => {
  it('coerces numeric strings to numbers and validates', () => {
    const job = jobFromRow(baseRow);
    expect(job.salary_min).toBe(100000);
    expect(job.salary_max).toBe(160000);
    expect(job.ghost_score).toBe(42);
    expect(job.ghost_reasons).toHaveLength(1);
  });

  it('preserves null salary and defaults a missing ghost_score to 0', () => {
    const job = jobFromRow({ ...baseRow, salary_min: null, salary_max: null, ghost_score: null });
    expect(job.salary_min).toBeNull();
    expect(job.salary_max).toBeNull();
    expect(job.ghost_score).toBe(0);
  });

  it('accepts values that are already numbers', () => {
    const job = jobFromRow({ ...baseRow, salary_min: 120000, ghost_score: 30 });
    expect(job.salary_min).toBe(120000);
    expect(job.ghost_score).toBe(30);
  });

  it('throws on an invalid row shape', () => {
    expect(() => jobFromRow({ ...baseRow, status: 'not_a_status' })).toThrow();
  });
});

describe('jobsFromRows', () => {
  it('maps many rows preserving order', () => {
    const rows = [
      { ...baseRow, id: '11111111-1111-4111-8111-111111111111' },
      { ...baseRow, id: '33333333-3333-4333-8333-333333333333' },
    ];
    expect(jobsFromRows(rows).map((j) => j.id)).toEqual([
      '11111111-1111-4111-8111-111111111111',
      '33333333-3333-4333-8333-333333333333',
    ]);
  });
});
