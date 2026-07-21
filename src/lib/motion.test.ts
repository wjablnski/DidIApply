import { describe, expect, it } from 'vitest';

import { DURATION, MAX_STAGGER_DELAY, STAGGER_STEP, staggerDelay } from './motion';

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
