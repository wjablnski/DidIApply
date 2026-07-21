import { describe, expect, it } from 'vitest';

import type { Job } from '@/types/job';
import {
  compareForBoard,
  effectivePosition,
  moveIdBetweenColumns,
  positionBetween,
  positionForDrop,
} from './ordering';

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
  it('puts a dragged card among untouched ones on the same scale', () => {
    // The whole point of the shared scale: a card given an explicit position
    // interleaves with cards that have never been dragged.
    const untouchedNew = job('new', '2026-06-01T00:00:00Z');
    const untouchedOld = job('old', '2026-01-01T00:00:00Z');
    const dragged = job('drag', '2026-03-01T00:00:00Z', positionBetween(
      effectivePosition(untouchedNew),
      effectivePosition(untouchedOld),
    ));

    const sorted = [untouchedOld, dragged, untouchedNew].sort(compareForBoard).map((j) => j.id);
    expect(sorted).toEqual(['new', 'drag', 'old']);
  });

  it('is a total order — ties fall back to id', () => {
    const a = job('a', '2026-01-01T00:00:00Z', 5);
    const b = job('b', '2026-01-01T00:00:00Z', 5);
    expect(compareForBoard(a, b)).toBeLessThan(0);
    expect(compareForBoard(b, a)).toBeGreaterThan(0);
    expect(compareForBoard(a, a)).toBe(0);
  });
});

describe('positionBetween', () => {
  it('takes the midpoint of two neighbours', () => {
    expect(positionBetween(0, 10)).toBe(5);
    expect(positionBetween(-4, -2)).toBe(-3);
  });

  it('steps beyond the end when there is no neighbour on one side', () => {
    expect(positionBetween(null, 10)).toBe(9);
    expect(positionBetween(10, null)).toBe(11);
  });

  it('handles an empty column', () => {
    expect(positionBetween(null, null)).toBe(0);
  });

  it('always lands strictly between its neighbours', () => {
    let before = 0;
    const after = 1;
    // Repeated midpoint insertion is the pathological case for fractional
    // ordering; it must stay strictly ordered for a realistic number of drags.
    for (let i = 0; i < 30; i++) {
      const mid = positionBetween(before, after);
      expect(mid).toBeGreaterThan(before);
      expect(mid).toBeLessThan(after);
      before = mid;
    }
  });
});

describe('positionForDrop', () => {
  const neighbours = [job('a', '2026-01-01T00:00:00Z', 0), job('b', '2026-01-01T00:00:00Z', 10)];

  it('drops above the first card', () => {
    expect(positionForDrop(neighbours, 0)).toBeLessThan(0);
  });

  it('drops between two cards', () => {
    expect(positionForDrop(neighbours, 1)).toBe(5);
  });

  it('drops below the last card', () => {
    expect(positionForDrop(neighbours, 2)).toBeGreaterThan(10);
  });

  it('clamps an index outside the column', () => {
    expect(positionForDrop(neighbours, 99)).toBe(positionForDrop(neighbours, 2));
    expect(positionForDrop(neighbours, -5)).toBe(positionForDrop(neighbours, 0));
  });

  it('handles an empty destination column', () => {
    expect(positionForDrop([], 0)).toBe(0);
  });
});

describe('moveIdBetweenColumns', () => {
  const columns = { saved: ['a', 'b'], applied: ['c'], offer: [] as string[] };

  it('moves a card to another column at the requested index', () => {
    expect(moveIdBetweenColumns(columns, 'a', 'applied', 0)).toEqual({
      saved: ['b'],
      applied: ['a', 'c'],
      offer: [],
    });
  });

  it('appends when the index is past the end', () => {
    expect(moveIdBetweenColumns(columns, 'a', 'applied', 99).applied).toEqual(['c', 'a']);
  });

  it('reorders within the same column', () => {
    expect(moveIdBetweenColumns(columns, 'a', 'saved', 1).saved).toEqual(['b', 'a']);
  });

  it('moves into an empty column', () => {
    expect(moveIdBetweenColumns(columns, 'c', 'offer', 0)).toEqual({
      saved: ['a', 'b'],
      applied: [],
      offer: ['c'],
    });
  });

  it('returns the input untouched for an unknown id', () => {
    expect(moveIdBetweenColumns(columns, 'nope', 'saved', 0)).toBe(columns);
  });

  it('does not mutate its input', () => {
    const before = { saved: ['a', 'b'], applied: ['c'] };
    moveIdBetweenColumns(before, 'a', 'applied', 0);
    expect(before).toEqual({ saved: ['a', 'b'], applied: ['c'] });
  });
});
