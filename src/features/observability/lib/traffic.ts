/**
 * Aggregate the rate limiter's own counters into the Traffic panel (Spec 25 §5).
 *
 * The counting already exists: since Phase 10, `rate_limit_hit()` has written one
 * row per caller per window for the parse ingress and the whole auth surface, and
 * **nothing has ever read it**. So this half of Spec 25 is a *read*, not a
 * pipeline — no table, no migration, no beacon.
 *
 * ## The rule this module enforces (Spec 25 §5.1)
 *
 * `rate_limit_hits.subject` holds `ip:<addr>` **in plaintext** (only emails are
 * hashed), and [Spec 19](../../../../docs/specs/19-data-rights.md) §2 excuses the
 * table from erasure on the explicit grounds that it is a self-pruning counter
 * nobody reads. Reading it is therefore allowed exactly as long as it stays a
 * counter: **this module aggregates and never lists.** A subject exists here for
 * the length of one `Set.add` and appears in no output type — there is no field a
 * component could render it from, no "noisiest caller" ranking, and no way to name
 * an address on a screen. Blocking a specific address is the edge's job (§6),
 * where it is already visible for an operational reason.
 *
 * Pure and `now`-injected, like `summary.ts` beside it: the windowing, the
 * gap-free hour axis and the rejection arithmetic are unit-tested, and the paged
 * service-role query that produces the rows is glue.
 */

import { POLICIES } from '@/features/security/policies';

/** One raw counter row as written by `public.rate_limit_hit()`. */
export interface RateLimitHitRow {
  bucket: string;
  /** Namespaced caller id. Counted, never carried into the output. */
  subject: string;
  window_start: string;
  hits: number;
}

/** The (limit, window) pair a bucket is counted against, keyed by bucket name. */
export type BucketLimits = Record<string, { limit: number; windowSeconds: number }>;

/**
 * The live policies, keyed by the bucket name they persist under. Derived rather
 * than restated, so a limit changed in `policies.ts` cannot leave this panel
 * reporting rejections against a number the limiter stopped using.
 */
export const POLICY_LIMITS: BucketLimits = Object.fromEntries(
  Object.values(POLICIES).map((policy) => [
    policy.name,
    { limit: policy.limit, windowSeconds: policy.windowSeconds },
  ]),
);

export interface TrafficBucket {
  /** The stored bucket name, e.g. `parse_job_ip`. Never a subject. */
  bucket: string;
  /** Requests counted in the window — every call, allowed or rejected. */
  requests: number;
  /**
   * How many *different* callers those requests came from.
   *
   * The number that makes a total mean something: 5 000 requests from one caller
   * and one request each from 5 000 callers are identical in `requests` and are
   * not remotely the same event.
   */
  distinctSubjects: number;
  /** The policy this bucket is counted against, or `null` if it no longer exists. */
  limit: number | null;
  windowSeconds: number | null;
  /** Requests over the limit, summed across windows. `0` when the limit is unknown. */
  rejectedRequests: number;
  /** Windows in which the limit was exceeded at all. */
  rejectedWindows: number;
  /** Requests per hour, oldest first, one entry per hour of the window — zeros included. */
  hourly: number[];
}

export interface TrafficSummary {
  windowHours: number;
  /** The hour axis, `YYYY-MM-DD HH` in UTC, oldest first. */
  hours: string[];
  totalRequests: number;
  rejectedRequests: number;
  /** Buckets with at least one request, busiest first, ties by name. */
  buckets: TrafficBucket[];
}

const HOUR_MS = 60 * 60 * 1000;

/** UTC `YYYY-MM-DD HH` for a timestamp — the sparkline's bucket key. */
export function utcHour(ms: number): string {
  return new Date(ms).toISOString().slice(0, 13).replace('T', ' ');
}

/**
 * Summarise the last `windowHours` of counters (default 24).
 *
 * 24 hours is not a choice so much as a fact about the data: `rate_limit_hit()`
 * sweeps windows older than a day, so a longer view would show a stretch that
 * empties itself as it ages and read as a lull that never happened. The panel
 * says "last 24 hours" for the same reason.
 *
 * The hour axis is **gap-free** — every hour of the window is present, including
 * the empty ones — because a series that omits quiet hours redraws a dead night
 * as a busy one, which is the exact misreading a traffic chart exists to prevent.
 */
export function summarizeTraffic(
  rows: readonly RateLimitHitRow[],
  {
    now,
    windowHours = 24,
    limits = POLICY_LIMITS,
  }: { now: Date; windowHours?: number; limits?: BucketLimits },
): TrafficSummary {
  const nowMs = now.getTime();
  const currentHour = Math.floor(nowMs / HOUR_MS) * HOUR_MS;
  const start = currentHour - (windowHours - 1) * HOUR_MS;

  const hours: string[] = [];
  for (let i = 0; i < windowHours; i += 1) hours.push(utcHour(start + i * HOUR_MS));

  interface Accumulator {
    requests: number;
    subjects: Set<string>;
    rejectedRequests: number;
    rejectedWindows: number;
    hourly: number[];
  }
  const byBucket = new Map<string, Accumulator>();

  for (const row of rows) {
    const t = new Date(row.window_start).getTime();
    if (!Number.isFinite(t) || t < start || t > nowMs) continue;
    // In range by the line above, so the slot is arithmetic rather than a lookup
    // that would need a branch for a case that cannot happen.
    const index = Math.floor((t - start) / HOUR_MS);

    const hits = Number.isFinite(row.hits) ? Math.max(0, row.hits) : 0;
    const acc =
      byBucket.get(row.bucket) ??
      ({
        requests: 0,
        subjects: new Set<string>(),
        rejectedRequests: 0,
        rejectedWindows: 0,
        hourly: new Array<number>(windowHours).fill(0),
      } satisfies Accumulator);

    acc.requests += hits;
    // The one and only place a subject is touched: counted, then dropped.
    acc.subjects.add(row.subject);
    acc.hourly[index] += hits;

    const policy = limits[row.bucket];
    if (policy) {
      const over = hits - policy.limit;
      if (over > 0) {
        acc.rejectedRequests += over;
        acc.rejectedWindows += 1;
      }
    }

    byBucket.set(row.bucket, acc);
  }

  const buckets: TrafficBucket[] = [...byBucket.entries()]
    .map(([bucket, acc]) => ({
      bucket,
      requests: acc.requests,
      distinctSubjects: acc.subjects.size,
      limit: limits[bucket]?.limit ?? null,
      windowSeconds: limits[bucket]?.windowSeconds ?? null,
      rejectedRequests: acc.rejectedRequests,
      rejectedWindows: acc.rejectedWindows,
      hourly: acc.hourly,
    }))
    // Busiest first; ties broken by name so the order never depends on row order.
    .sort((a, b) => b.requests - a.requests || a.bucket.localeCompare(b.bucket));

  return {
    windowHours,
    hours,
    totalRequests: buckets.reduce((sum, b) => sum + b.requests, 0),
    rejectedRequests: buckets.reduce((sum, b) => sum + b.rejectedRequests, 0),
    buckets,
  };
}
