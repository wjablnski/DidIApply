/**
 * Rate-limit decision logic (Spec 09 §3.3, §7).
 *
 * The store is a parameter, so every rule here — including the fail-open policy —
 * is unit-tested without a database. `store.ts` is the only file that knows about
 * Supabase.
 */

import type { RateLimitPolicy } from './policies';

export interface RateLimitDecision {
  allowed: boolean;
  /** Requests left in the current window. */
  remaining: number;
  /** Whole seconds until the window closes; `0` when allowed. */
  retryAfter: number;
}

/** Counts one hit and reports the outcome. Rejects (throws) when unreachable. */
export type RateLimitStore = (
  policy: RateLimitPolicy,
  subject: string,
) => Promise<RateLimitDecision>;

/**
 * Notified with the policy name when a fail-open happens (Spec 20 §4). Injected —
 * so this module stays pure and testable, and the observability write it triggers
 * lives in glue. Defaults to a no-op; a caller that wants the fail-open recorded
 * passes the best-effort recorder.
 */
export type FailOpenReporter = (policyName: string) => void;

const noopReporter: FailOpenReporter = () => {};

const ALLOWED_ON_FAILURE: RateLimitDecision = { allowed: true, remaining: 0, retryAfter: 0 };

/**
 * Count one hit against `policy` for `subject`.
 *
 * **Fails open.** A limiter that cannot reach its store must not become an outage
 * that locks every user out of their own board. The trade is explicit and logged
 * — and, since Spec 20, also *recorded* via `reportFailOpen`, so a limiter that is
 * down for a day is no longer a silent line in a log nobody reads.
 */
export async function enforce(
  policy: RateLimitPolicy,
  subject: string,
  store: RateLimitStore,
  reportFailOpen: FailOpenReporter = noopReporter,
): Promise<RateLimitDecision> {
  try {
    return await store(policy, subject);
  } catch (error) {
    console.warn(`[rate-limit] ${policy.name} store unavailable, allowing request`, error);
    reportFailOpen(policy.name);
    return ALLOWED_ON_FAILURE;
  }
}

/**
 * Apply several policies to one request, stopping at the first that denies.
 *
 * Short-circuiting is deliberate: once the answer is 429, counting the remaining
 * policies only adds round trips to a request that is already rejected.
 */
export async function enforceAll(
  checks: ReadonlyArray<{ policy: RateLimitPolicy; subject: string }>,
  store: RateLimitStore,
  reportFailOpen: FailOpenReporter = noopReporter,
): Promise<RateLimitDecision> {
  let last: RateLimitDecision = ALLOWED_ON_FAILURE;
  for (const { policy, subject } of checks) {
    last = await enforce(policy, subject, store, reportFailOpen);
    if (!last.allowed) return last;
  }
  return last;
}
