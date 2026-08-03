import { describe, expect, it } from 'vitest';
import { JOB_STATUSES } from '@/types/job';
import { daysUntilNextAction, isOverdue, nextActionKind, offersNextAction } from './next-action';

describe('nextActionKind', () => {
  // Exhaustive over the exported enum array (Spec 22 §5.4): a new JobStatus
  // added to JOB_STATUSES falls out of this table as `undefined` and fails
  // here until someone decides what a next-action date means for it.
  const expected: Record<(typeof JOB_STATUSES)[number], ReturnType<typeof nextActionKind>> = {
    saved: 'deadline',
    applied: 'follow_up',
    interviewing: 'interview',
    offer: 'decision',
    rejected: null,
    ghosted: null,
  };

  it.each(JOB_STATUSES)('maps %s to its spec-defined kind', (status) => {
    expect(nextActionKind(status)).toBe(expected[status]);
  });

  it.each(JOB_STATUSES)('offersNextAction agrees with nextActionKind for %s', (status) => {
    expect(offersNextAction(status)).toBe(expected[status] !== null);
  });
});

describe('daysUntilNextAction', () => {
  const tz = 'Europe/Warsaw';

  it('is 0 for today', () => {
    const now = Date.parse('2026-06-15T10:00:00Z');
    expect(daysUntilNextAction('2026-06-15', now, tz)).toBe(0);
  });

  it('is 1 for tomorrow', () => {
    const now = Date.parse('2026-06-15T10:00:00Z');
    expect(daysUntilNextAction('2026-06-16', now, tz)).toBe(1);
  });

  it('is -1 for yesterday', () => {
    const now = Date.parse('2026-06-15T10:00:00Z');
    expect(daysUntilNextAction('2026-06-14', now, tz)).toBe(-1);
  });

  it('is positive N for N days out', () => {
    const now = Date.parse('2026-06-15T10:00:00Z');
    expect(daysUntilNextAction('2026-06-20', now, tz)).toBe(5);
  });

  it('is negative N for N days overdue', () => {
    const now = Date.parse('2026-06-15T10:00:00Z');
    expect(daysUntilNextAction('2026-06-08', now, tz)).toBe(-7);
  });

  it('spans a DST spring-forward without drifting a day (Europe/Warsaw, 2026-03-29)', () => {
    // 2026-03-29 is Warsaw's spring-forward day (a 23-hour day). Diffing two
    // calendar day-keys as UTC pseudo-instants must still read exactly 7,
    // not 6.958-rounds-to-7-or-6 depending on how the diff was taken.
    const now = Date.parse('2026-03-25T09:00:00Z');
    expect(daysUntilNextAction('2026-04-01', now, tz)).toBe(7);
  });

  it('returns null for an unparseable date', () => {
    const now = Date.parse('2026-06-15T10:00:00Z');
    expect(daysUntilNextAction('not-a-date', now, tz)).toBeNull();
  });

  it('returns null for a non-finite now', () => {
    expect(daysUntilNextAction('2026-06-15', Number.NaN, tz)).toBeNull();
  });
});

describe('isOverdue', () => {
  it('is true only for negative offsets', () => {
    expect(isOverdue(-1)).toBe(true);
    expect(isOverdue(0)).toBe(false);
    expect(isOverdue(1)).toBe(false);
  });
});
