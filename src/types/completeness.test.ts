import { describe, expect, it } from 'vitest';

import type { ExtractedJobDraft } from './parse-job';
import { jobCompleteness } from './completeness';

function draft(overrides: Partial<ExtractedJobDraft> = {}): ExtractedJobDraft {
  return {
    title: 'Engineer',
    company: 'Acme',
    salary_min: null,
    salary_max: null,
    currency: null,
    work_mode: null,
    contract_type: null,
    seniority: null,
    description: null,
    url: null,
    postedAt: null,
    validThrough: null,
    ...overrides,
  };
}

describe('jobCompleteness', () => {
  it('is 0.25 (2/8) for a title+company-only draft', () => {
    expect(jobCompleteness(draft())).toBe(0.25);
  });

  it('is 1 when every scored field is present', () => {
    expect(
      jobCompleteness(
        draft({
          salary_min: 100,
          currency: 'USD',
          work_mode: 'remote',
          contract_type: 'full_time',
          description: 'Build things across the stack.',
          postedAt: '2026-06-01T00:00:00.000Z',
        }),
      ),
    ).toBe(1);
  });

  it('counts a salary when only one bound is present', () => {
    expect(jobCompleteness(draft({ salary_max: 200 }))).toBe(0.38); // 3/8 → 0.375 → 0.38
  });

  it('does not count a whitespace-only description', () => {
    expect(jobCompleteness(draft({ description: '   ' }))).toBe(0.25);
  });
});
