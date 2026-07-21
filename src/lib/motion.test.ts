import { describe, expect, it } from 'vitest';

import { DURATION, MAX_STAGGER_DELAY, STAGGER_STEP, burstPieces, staggerDelay } from './motion';

describe('DURATION', () => {
  it('keeps every duration short enough that a visitor never waits on it', () => {
    for (const seconds of Object.values(DURATION)) {
      expect(seconds).toBeGreaterThan(0);
      expect(seconds).toBeLessThanOrEqual(1);
    }
  });

  it('makes hover feedback the fastest of the three', () => {
    // Feedback that lags behind the pointer reads as a broken control.
    expect(DURATION.feedback).toBeLessThan(DURATION.enter);
    expect(DURATION.feedback).toBeLessThan(DURATION.demo);
  });
});

describe('staggerDelay', () => {
  it('gives the first item no delay', () => {
    expect(staggerDelay(0)).toBe(0);
  });

  it('spaces consecutive items by the step', () => {
    expect(staggerDelay(1)).toBeCloseTo(STAGGER_STEP);
    expect(staggerDelay(2)).toBeCloseTo(STAGGER_STEP * 2);
  });

  it('caps the delay so a long list never leaves its tail waiting', () => {
    expect(staggerDelay(50)).toBe(MAX_STAGGER_DELAY);
    expect(staggerDelay(1000)).toBe(MAX_STAGGER_DELAY);
  });

  it('accepts a custom step', () => {
    expect(staggerDelay(2, 0.05)).toBeCloseTo(0.1);
  });

  it('treats negative and non-finite indices as the first item', () => {
    expect(staggerDelay(-3)).toBe(0);
    expect(staggerDelay(Number.NaN)).toBe(0);
  });
});

describe('burstPieces', () => {
  it('produces the requested number of pieces', () => {
    expect(burstPieces(14, 1)).toHaveLength(14);
    expect(burstPieces(0, 1)).toHaveLength(0);
  });

  it('is deterministic for a given seed', () => {
    // Random during render is impure — React's compiler rejects it — and a pure
    // function is the only version a test can pin down.
    expect(burstPieces(6, 3)).toEqual(burstPieces(6, 3));
  });

  it('gives successive celebrations visibly different bursts', () => {
    expect(burstPieces(6, 1)).not.toEqual(burstPieces(6, 2));
  });

  it('sprays pieces outward, never leaving one at the origin', () => {
    for (const piece of burstPieces(20, 7)) {
      expect(Math.hypot(piece.x, piece.y)).toBeGreaterThan(50);
    }
  });

  it('spreads pieces around the full circle', () => {
    const pieces = burstPieces(12, 4);
    expect(pieces.some((p) => p.x > 0)).toBe(true);
    expect(pieces.some((p) => p.x < 0)).toBe(true);
    expect(pieces.some((p) => p.y > 0)).toBe(true);
    expect(pieces.some((p) => p.y < 0)).toBe(true);
  });

  it('survives a negative or fractional count', () => {
    expect(burstPieces(-5, 1)).toEqual([]);
    expect(burstPieces(3.7, 1)).toHaveLength(3);
  });
});
