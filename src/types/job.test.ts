import { describe, expect, it } from 'vitest';

import {
  GhostReason,
  Job,
  JobStatus,
  JobUpdate,
  WorkMode,
  ghostBand,
} from './job';

const validJob = {
  id: '11111111-1111-4111-8111-111111111111',
  user_id: '22222222-2222-4222-8222-222222222222',
  title: 'Senior Engineer',
  company: 'Acme',
  salary_min: 100000,
  salary_max: 140000,
  currency: 'USD',
  work_mode: 'remote',
  contract_type: 'full_time',
  description: 'Build things.',
  status: 'saved',
  url: 'https://example.com/job/1',
  ghost_score: 12,
  ghost_reasons: [],
  source_url: 'https://example.com/job/1',
  created_at: '2026-07-01T00:00:00.000Z',
  updated_at: '2026-07-01T00:00:00.000Z',
};

describe('ghostBand', () => {
  it.each([
    [0, 'clear'],
    [29, 'clear'],
    [30, 'caution'],
    [59, 'caution'],
    [60, 'high_risk'],
    [100, 'high_risk'],
  ] as const)('maps score %i to %s', (score, band) => {
    expect(ghostBand(score)).toBe(band);
  });
});

describe('Job schema', () => {
  it('accepts a valid job', () => {
    expect(Job.parse(validJob)).toMatchObject({ title: 'Senior Engineer' });
  });

  it('allows nullable optional fields', () => {
    const nulled = {
      ...validJob,
      salary_min: null,
      salary_max: null,
      currency: null,
      work_mode: null,
      contract_type: null,
      description: null,
      url: null,
      source_url: null,
    };
    expect(Job.parse(nulled).currency).toBeNull();
  });

  it('rejects salary_max below salary_min via refine', () => {
    const result = Job.safeParse({ ...validJob, salary_min: 200000, salary_max: 100000 });
    expect(result.success).toBe(false);
  });

  it('rejects an invalid status enum value', () => {
    expect(Job.safeParse({ ...validJob, status: 'archived' }).success).toBe(false);
  });

  it('rejects a currency that is not 3 chars', () => {
    expect(Job.safeParse({ ...validJob, currency: 'US' }).success).toBe(false);
  });

  it('rejects ghost_score out of range', () => {
    expect(Job.safeParse({ ...validJob, ghost_score: 150 }).success).toBe(false);
  });
});

describe('enums', () => {
  it('exposes the expected values', () => {
    expect(WorkMode.options).toEqual(['remote', 'hybrid', 'on_site']);
    expect(JobStatus.options).toEqual([
      'saved',
      'applied',
      'interviewing',
      'offer',
      'rejected',
      'ghosted',
    ]);
  });
});

describe('GhostReason schema', () => {
  it('parses a well-formed reason', () => {
    const reason = { code: 'stale_posting', label: 'Old', weight: 20, severity: 'medium' };
    expect(GhostReason.parse(reason).severity).toBe('medium');
  });

  it('rejects a bad severity', () => {
    expect(
      GhostReason.safeParse({ code: 'x', label: 'y', weight: 1, severity: 'extreme' }).success,
    ).toBe(false);
  });
});

describe('JobUpdate schema', () => {
  it('allows a partial update', () => {
    expect(JobUpdate.parse({ status: 'applied' })).toEqual({ status: 'applied' });
  });

  it('allows an empty update', () => {
    expect(JobUpdate.parse({})).toEqual({});
  });

  it('allows the two user-owned fields', () => {
    expect(JobUpdate.parse({ status: 'applied', description: 'my notes' })).toEqual({
      status: 'applied',
      description: 'my notes',
    });
    expect(JobUpdate.parse({ description: null })).toEqual({ description: null });
  });

  it('rejects an invalid field value', () => {
    expect(JobUpdate.safeParse({ status: 'lunar' }).success).toBe(false);
  });

  it('rejects fields extracted from the posting — they are a record, not user data', () => {
    for (const patch of [
      { title: 'Rewritten' },
      { company: 'Rewritten' },
      { salary_min: 1 },
      { currency: 'PLN' },
      { work_mode: 'remote' },
      { contract_type: 'full_time' },
      { url: 'https://example.com/x' },
      { ghost_score: 0 },
    ]) {
      expect(JobUpdate.safeParse(patch).success).toBe(false);
    }
  });
});
