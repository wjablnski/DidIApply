import { describe, expect, it } from 'vitest';

import { resolveWeeklyTarget, WeeklyTarget } from './schema';

describe('WeeklyTarget', () => {
  it('accepts the inclusive bounds and null', () => {
    expect(WeeklyTarget.parse(1)).toBe(1);
    expect(WeeklyTarget.parse(100)).toBe(100);
    expect(WeeklyTarget.parse(null)).toBeNull();
  });

  it.each([0, 101, 2.5, -3])('rejects %s', (value) => {
    expect(WeeklyTarget.safeParse(value).success).toBe(false);
  });

  it('rejects a non-number', () => {
    expect(WeeklyTarget.safeParse('five').success).toBe(false);
  });
});

describe('resolveWeeklyTarget', () => {
  it('passes a valid target through', () => {
    expect(resolveWeeklyTarget(5)).toBe(5);
  });

  it('degrades anything unusable to "no target" rather than throwing', () => {
    expect(resolveWeeklyTarget(undefined)).toBeNull();
    expect(resolveWeeklyTarget(null)).toBeNull();
    expect(resolveWeeklyTarget(0)).toBeNull();
    expect(resolveWeeklyTarget(1000)).toBeNull();
    expect(resolveWeeklyTarget('5')).toBeNull();
  });
});
