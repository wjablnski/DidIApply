import { describe, expect, it } from 'vitest';

import { perMinuteLimiter, TokenBucketLimiter } from './rate-limit';

describe('TokenBucketLimiter', () => {
  it('allows up to capacity, then denies', () => {
    const t = 0;
    const limiter = new TokenBucketLimiter({ capacity: 3, refillPerMs: 0, now: () => t });

    expect(limiter.consume('u1').allowed).toBe(true);
    expect(limiter.consume('u1').allowed).toBe(true);
    expect(limiter.consume('u1')).toEqual({ allowed: true, remaining: 0 });
    expect(limiter.consume('u1')).toEqual({ allowed: false, remaining: 0 });
  });

  it('refills over elapsed time up to capacity', () => {
    let t = 0;
    const limiter = new TokenBucketLimiter({ capacity: 2, refillPerMs: 1 / 1000, now: () => t });

    limiter.consume('u1');
    limiter.consume('u1');
    expect(limiter.consume('u1').allowed).toBe(false);

    t = 1000; // +1 token
    expect(limiter.consume('u1').allowed).toBe(true);
    expect(limiter.consume('u1').allowed).toBe(false);

    t = 10_000; // caps at capacity (2), not more
    expect(limiter.consume('u1').allowed).toBe(true);
    expect(limiter.consume('u1').allowed).toBe(true);
    expect(limiter.consume('u1').allowed).toBe(false);
  });

  it('defaults to the real clock when none is injected', () => {
    const limiter = new TokenBucketLimiter({ capacity: 1, refillPerMs: 0 });
    expect(limiter.consume('u').allowed).toBe(true);
    expect(limiter.consume('u').allowed).toBe(false);
  });

  it('tracks each key independently', () => {
    const t = 0;
    const limiter = new TokenBucketLimiter({ capacity: 1, refillPerMs: 0, now: () => t });

    expect(limiter.consume('a').allowed).toBe(true);
    expect(limiter.consume('a').allowed).toBe(false);
    expect(limiter.consume('b').allowed).toBe(true);
  });
});

describe('perMinuteLimiter', () => {
  it('permits `perMinute` calls in a burst', () => {
    const t = 0;
    const limiter = perMinuteLimiter(5, () => t);
    for (let i = 0; i < 5; i++) expect(limiter.consume('u').allowed).toBe(true);
    expect(limiter.consume('u').allowed).toBe(false);
  });

  it('refills one slot after 1/perMinute of a minute', () => {
    let t = 0;
    const limiter = perMinuteLimiter(60, () => t); // 1 token per 1000ms
    for (let i = 0; i < 60; i++) limiter.consume('u');
    expect(limiter.consume('u').allowed).toBe(false);
    t = 1000;
    expect(limiter.consume('u').allowed).toBe(true);
  });
});
