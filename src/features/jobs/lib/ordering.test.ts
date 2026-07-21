import { describe, expect, it } from 'vitest';

import type { Job } from '@/types/job';
import { appendPosition, compareForBoard, effectivePosition, isLastInColumn } from './ordering';

function job(id: string, created_at: string, position: number | null = null): Job {
  return { id, created_at, position } as unknown as Job;
}

describe('effectivePosition', () => {
  it('uses the stored position when there is one', () => {
    expect(effectivePosition(job('a', '2026-01-01T00:00:00Z', 12.5))).toBe(12.5);
    expect(effectivePosition(job('a', '2026-01-01T00:00:00Z', 0))).toBe(0);
    expect(effectivePosition(job('a', '2026-01-01T00:00:00Z', -3))).toBe(-3);
  });

  it('falls back to negated creation time, so newer sorts first', () => {
    const older = effectivePosition(job('a', '2026-01-01T00:00:00Z'));
    const newer = effectivePosition(job('b', '2026-06-01T00:00:00Z'));
    expect(newer).toBeLessThan(older);
  });

  it('sorts an unparseable date to the top instead of throwing', () => {
    expect(effectivePosition(job('a', 'not-a-date'))).toBe(Number.NEGATIVE_INFINITY);
  });

  it('ignores a non-finite stored position', () => {
    expect(effectivePosition(job('a', '2026-01-01T00:00:00Z', Number.NaN))).not.toBeNaN();
  });
});

describe('compareForBoard', () => {
  it('orders untouched cards newest first', () => {
    const older = job('old', '2026-01-01T00:00:00Z');
    const newer = job('new', '2026-06-01T00:00:00Z');
    expect([older, newer].sort(compareForBoard).map((j) => j.id)).toEqual(['new', 'old']);
  });

  it('is a total order — ties fall back to id', () => {
    const a = job('a', '2026-01-01T00:00:00Z', 5);
    const b = job('b', '2026-01-01T00:00:00Z', 5);
    expect(compareForBoard(a, b)).toBeLessThan(0);
    expect(compareForBoard(b, a)).toBeGreaterThan(0);
    expect(compareForBoard(a, a)).toBe(0);
  });
});

describe('appendPosition', () => {
  it('drops into an empty column at 0', () => {
    expect(appendPosition([])).toBe(0);
  });

  it('lands after every untouched card — the whole point of the shared scale', () => {
    const a = job('a', '2026-06-01T00:00:00Z');
    const b = job('b', '2026-01-01T00:00:00Z');
    const dropped = { ...job('c', '2026-07-01T00:00:00Z'), position: appendPosition([a, b]) };

    // `c` is the NEWEST by date, so without the stored position it would sort to
    // the top; the append must beat that and pin it to the bottom.
    expect([a, b, dropped as Job].sort(compareForBoard).map((j) => j.id)).toEqual(['a', 'b', 'c']);
  });

  it('keeps arrival order across successive appends', () => {
    const untouched = job('a', '2026-06-01T00:00:00Z');
    const first = { ...job('b', '2026-01-01T00:00:00Z'), position: appendPosition([untouched]) };
    const second = {
      ...job('c', '2026-02-01T00:00:00Z'),
      position: appendPosition([untouched, first as Job]),
    };

    expect(
      [untouched, first as Job, second as Job].sort(compareForBoard).map((j) => j.id),
    ).toEqual(['a', 'b', 'c']);
  });

  it('survives a column of unparseable dates', () => {
    expect(appendPosition([job('a', 'not-a-date')])).toBe(0);
  });
});

describe('isLastInColumn', () => {
  const oldest = job('old', '2026-01-01T00:00:00Z');
  const newest = job('new', '2026-06-01T00:00:00Z');

  it('is true for the bottom card — the same-column no-op guard', () => {
    // Untouched cards sort newest-first, so the OLDEST is the bottom one.
    expect(isLastInColumn(oldest, [newest])).toBe(true);
  });

  it('is false for any card with something below it', () => {
    expect(isLastInColumn(newest, [oldest])).toBe(false);
  });

  it('is true against an empty column', () => {
    expect(isLastInColumn(oldest, [])).toBe(true);
  });

  it('respects stored positions over dates', () => {
    const appended = { ...job('x', '2026-01-01T00:00:00Z'), position: 5 } as Job;
    expect(isLastInColumn(appended, [newest, oldest])).toBe(true);
    expect(isLastInColumn(newest, [appended])).toBe(false);
  });
});
