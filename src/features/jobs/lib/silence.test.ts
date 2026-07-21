import { describe, expect, it } from 'vitest';

import type { Job, JobStatus } from '@/types/job';
import {
  SILENCE_THRESHOLDS,
  countSilent,
  isSilent,
  isWaitingStatus,
  likelyGhosted,
  silenceOf,
} from './silence';

const NOW = Date.parse('2026-07-21T12:00:00Z');
const DAY = 86_400_000;

/** A job that entered `status` exactly `daysAgo` days before NOW. */
function job(status: JobStatus, daysAgo: number, id: string = status): Job {
  const at = new Date(NOW - daysAgo * DAY).toISOString();
  return { id, status, status_changed_at: at, created_at: at } as unknown as Job;
}

describe('isWaitingStatus', () => {
  it('is true only where somebody owes the user a reply', () => {
    expect(isWaitingStatus('applied')).toBe(true);
    expect(isWaitingStatus('interviewing')).toBe(true);
  });

  it('is false for saved and for every terminal status', () => {
    for (const status of ['saved', 'offer', 'rejected', 'ghosted'] as const) {
      expect(isWaitingStatus(status)).toBe(false);
    }
  });
});

describe('silenceOf — no clock', () => {
  it('returns null for statuses that are not waiting, however old', () => {
    for (const status of ['saved', 'offer', 'rejected', 'ghosted'] as const) {
      expect(silenceOf(job(status, 999), NOW)).toBeNull();
    }
  });

  it('returns null for an unparseable timestamp instead of NaN days', () => {
    const broken = {
      status: 'applied',
      status_changed_at: 'not-a-date',
      created_at: 'also-not-a-date',
    } as unknown as Job;
    expect(silenceOf(broken, NOW)).toBeNull();
  });

  it('falls back to created_at when status_changed_at is absent', () => {
    // A row read by a client deployed ahead of migration 0006. It should degrade
    // to its honest floor, not silently lose its clock.
    const preMigration = {
      status: 'applied',
      status_changed_at: null,
      created_at: new Date(NOW - 40 * DAY).toISOString(),
    } as unknown as Job;
    expect(silenceOf(preMigration, NOW)).toEqual({ days: 40, stage: 'ghosted_likely' });
  });

  it('returns null for a non-finite now', () => {
    expect(silenceOf(job('applied', 40), Number.NaN)).toBeNull();
  });
});

describe('silenceOf — day counting', () => {
  it('counts whole elapsed days, not calendar days', () => {
    // Two hours ago is zero days of silence even if it crossed midnight.
    const twoHours = { status: 'applied', status_changed_at: new Date(NOW - 2 * 3_600_000).toISOString() } as unknown as Job;
    expect(silenceOf(twoHours, NOW)?.days).toBe(0);
  });

  it('floors a partial day', () => {
    const job = {
      status: 'applied',
      status_changed_at: new Date(NOW - (3 * DAY + 23 * 3_600_000)).toISOString(),
    } as unknown as Job;
    expect(silenceOf(job, NOW)?.days).toBe(3);
  });

  it('clamps a future timestamp to zero rather than reporting negative silence', () => {
    const skewed = { status: 'applied', status_changed_at: new Date(NOW + DAY).toISOString() } as unknown as Job;
    expect(silenceOf(skewed, NOW)).toEqual({ days: 0, stage: 'active' });
  });
});

// Off-by-one is the only real bug this module can have, so the thresholds are
// tested from both sides of every boundary rather than at comfortable midpoints.
describe('silenceOf — thresholds', () => {
  const cases = [
    { status: 'applied', quiet: 14, stale: 21, ghosted: 30 },
    { status: 'interviewing', quiet: 7, stale: 14, ghosted: 21 },
  ] as const;

  for (const { status, quiet, stale, ghosted } of cases) {
    describe(status, () => {
      it(`is active below ${quiet} days and quiet at exactly ${quiet}`, () => {
        expect(silenceOf(job(status, quiet - 1), NOW)?.stage).toBe('active');
        expect(silenceOf(job(status, quiet), NOW)?.stage).toBe('quiet');
      });

      it(`is quiet below ${stale} days and stale at exactly ${stale}`, () => {
        expect(silenceOf(job(status, stale - 1), NOW)?.stage).toBe('quiet');
        expect(silenceOf(job(status, stale), NOW)?.stage).toBe('stale');
      });

      it(`is stale below ${ghosted} days and ghosted_likely at exactly ${ghosted}`, () => {
        expect(silenceOf(job(status, ghosted - 1), NOW)?.stage).toBe('stale');
        expect(silenceOf(job(status, ghosted), NOW)?.stage).toBe('ghosted_likely');
      });

      it('stays ghosted_likely indefinitely', () => {
        expect(silenceOf(job(status, 900), NOW)?.stage).toBe('ghosted_likely');
      });

      it('is active on day zero', () => {
        expect(silenceOf(job(status, 0), NOW)).toEqual({ days: 0, stage: 'active' });
      });
    });
  }

  it('holds interviewing to a stricter standard than applied', () => {
    // The whole reason for two threshold sets: the same elapsed time means
    // something different after an interview than before a first reply.
    const days = 15;
    expect(silenceOf(job('applied', days), NOW)?.stage).toBe('quiet');
    expect(silenceOf(job('interviewing', days), NOW)?.stage).toBe('stale');
  });

  it('keeps every threshold table strictly ascending', () => {
    for (const t of Object.values(SILENCE_THRESHOLDS)) {
      expect(t.quiet).toBeLessThan(t.stale);
      expect(t.stale).toBeLessThan(t.ghosted_likely);
    }
  });
});

describe('isSilent', () => {
  it('is false for active and for lanes with no clock', () => {
    expect(isSilent(job('applied', 3), NOW)).toBe(false);
    expect(isSilent(job('saved', 500), NOW)).toBe(false);
  });

  it('is true from quiet upwards', () => {
    expect(isSilent(job('applied', 14), NOW)).toBe(true);
    expect(isSilent(job('applied', 40), NOW)).toBe(true);
  });
});

describe('countSilent', () => {
  it('counts only the jobs that have gone quiet', () => {
    const jobs = [
      job('applied', 40, 'a'),
      job('applied', 2, 'b'),
      job('interviewing', 8, 'c'),
      job('saved', 800, 'd'),
      job('rejected', 800, 'e'),
    ];
    expect(countSilent(jobs, NOW)).toBe(2);
  });

  it('is zero for an empty board', () => {
    expect(countSilent([], NOW)).toBe(0);
  });
});

describe('likelyGhosted', () => {
  it('returns only ghosted_likely jobs, longest silence first', () => {
    const jobs = [
      job('applied', 31, 'just-over'),
      job('applied', 10, 'fresh'),
      job('applied', 120, 'ancient'),
      job('interviewing', 25, 'post-interview'),
      job('ghosted', 900, 'already-ghosted'),
    ];
    expect(likelyGhosted(jobs, NOW).map((j) => j.id)).toEqual([
      'ancient',
      'just-over',
      'post-interview',
    ]);
  });

  it('excludes jobs the user has already resolved', () => {
    expect(likelyGhosted([job('ghosted', 900), job('rejected', 900)], NOW)).toEqual([]);
  });
});
