import { describe, expect, it } from 'vitest';

import type { Job } from '@/types/job';
import {
  archivedCountByStatus,
  countByStatus,
  formatMoney,
  groupJobsByStatus,
  isArchived,
  isOfferWin,
} from './board';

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

describe('isArchived', () => {
  it('is false when archived_at is null', () => {
    const job = makeJob({
      id: 'a',
      status: 'saved',
      created_at: '2026-07-01T00:00:00.000Z',
      archived_at: null,
    });
    expect(isArchived(job)).toBe(false);
  });

  it('is true when archived_at is set', () => {
    const job = makeJob({
      id: 'a',
      status: 'saved',
      created_at: '2026-07-01T00:00:00.000Z',
      archived_at: '2026-07-10T00:00:00.000Z',
    });
    expect(isArchived(job)).toBe(true);
  });
});

describe('archivedCountByStatus', () => {
  it('counts only archived jobs per status, zero elsewhere', () => {
    const jobs = [
      makeJob({
        id: 'a',
        status: 'rejected',
        created_at: '2026-07-01T00:00:00.000Z',
        archived_at: '2026-07-10T00:00:00.000Z',
      }),
      makeJob({
        id: 'b',
        status: 'rejected',
        created_at: '2026-07-02T00:00:00.000Z',
        archived_at: '2026-07-11T00:00:00.000Z',
      }),
      makeJob({
        id: 'c',
        status: 'ghosted',
        created_at: '2026-07-03T00:00:00.000Z',
        archived_at: null,
      }),
    ];
    const counts = archivedCountByStatus(jobs);
    expect(counts.rejected).toBe(2);
    expect(counts.ghosted).toBe(0);
    expect(counts.saved).toBe(0);
  });

  it('does not count non-archived jobs even when other jobs in the same status are archived', () => {
    const jobs = [
      makeJob({
        id: 'a',
        status: 'saved',
        created_at: '2026-07-01T00:00:00.000Z',
        archived_at: '2026-07-10T00:00:00.000Z',
      }),
      makeJob({
        id: 'b',
        status: 'saved',
        created_at: '2026-07-02T00:00:00.000Z',
        archived_at: null,
      }),
    ];
    expect(archivedCountByStatus(jobs).saved).toBe(1);
  });
});

describe('formatMoney', () => {
  it('formats with the currency style and no fraction digits', () => {
    expect(formatMoney(100_000, 'USD', 'en-US')).toBe('$100,000');
  });

  it('falls back to a grouped number + code for a malformed currency', () => {
    // A non-ISO code makes Intl throw; the helper degrades gracefully.
    expect(formatMoney(1000, 'US', 'en-US')).toBe('1,000 US');
  });

  it('formats a plain number when no currency is given', () => {
    expect(formatMoney(2500, null, 'en-US')).toBe('2,500');
  });
});

describe('isOfferWin', () => {
  it('fires when a job arrives in Offer from anywhere else', () => {
    expect(isOfferWin('interviewing', 'offer')).toBe(true);
    expect(isOfferWin('saved', 'offer')).toBe(true);
    expect(isOfferWin('rejected', 'offer')).toBe(true);
  });

  it('does not re-fire for a job already in Offer', () => {
    // Re-dropping a card in the column it is already in would otherwise replay
    // the celebration, and a moment that repeats stops meaning anything.
    expect(isOfferWin('offer', 'offer')).toBe(false);
  });

  it('treats an unknown previous status as arriving', () => {
    expect(isOfferWin(null, 'offer')).toBe(true);
    expect(isOfferWin(undefined, 'offer')).toBe(true);
  });

  it('ignores every other destination', () => {
    for (const to of ['saved', 'applied', 'interviewing', 'rejected', 'ghosted'] as const) {
      expect(isOfferWin('applied', to)).toBe(false);
    }
  });
});
