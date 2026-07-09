/**
 * Per-user token-bucket rate limiter (Spec 02 §7).
 *
 * NOTE (Phase 3 baseline): this is an in-memory limiter, so it bounds a single
 * server instance only. It is a deliberate first step — the spec leaves the
 * durable backing store (Supabase table / Upstash) as a follow-up. The logic is
 * pure (clock injectable) and unit-tested; swapping the store later keeps the
 * `consume` contract.
 */

export interface RateLimitResult {
  allowed: boolean;
  /** Whole tokens left in the bucket after this call. */
  remaining: number;
}

export interface TokenBucketOptions {
  /** Maximum tokens (burst size). */
  capacity: number;
  /** Tokens replenished per millisecond. */
  refillPerMs: number;
  /** Injectable clock for testing. Defaults to `Date.now`. */
  now?: () => number;
}

export class TokenBucketLimiter {
  private readonly capacity: number;
  private readonly refillPerMs: number;
  private readonly now: () => number;
  private readonly buckets = new Map<string, { tokens: number; last: number }>();

  constructor(options: TokenBucketOptions) {
    this.capacity = options.capacity;
    this.refillPerMs = options.refillPerMs;
    this.now = options.now ?? Date.now;
  }

  /** Attempt to spend `cost` tokens for `key`, refilling by elapsed time first. */
  consume(key: string, cost = 1): RateLimitResult {
    const t = this.now();
    const prev = this.buckets.get(key) ?? { tokens: this.capacity, last: t };
    const elapsed = Math.max(0, t - prev.last);
    const refilled = Math.min(this.capacity, prev.tokens + elapsed * this.refillPerMs);

    if (refilled >= cost) {
      const tokens = refilled - cost;
      this.buckets.set(key, { tokens, last: t });
      return { allowed: true, remaining: Math.floor(tokens) };
    }

    this.buckets.set(key, { tokens: refilled, last: t });
    return { allowed: false, remaining: Math.floor(refilled) };
  }
}

/** Build a limiter allowing `perMinute` parses per user, refilling continuously. */
export function perMinuteLimiter(perMinute: number, now?: () => number): TokenBucketLimiter {
  return new TokenBucketLimiter({ capacity: perMinute, refillPerMs: perMinute / 60_000, now });
}
