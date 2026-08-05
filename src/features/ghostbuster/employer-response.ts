/**
 * Employer response signal (Spec 33 §3–§4) — turns the raw cross-user
 * aggregate from `company_response_stats` into a `GhostReason | null`.
 *
 * Pure: takes the SQL function's result shape and returns a reason or
 * nothing. No I/O — the route owns the RPC call, this owns the judgement.
 */

import type { GhostReason } from '@/types/job';
import { reasonFromCode } from './rules';

/** `SILENCE_THRESHOLDS.applied.ghosted_likely` (Spec 33 §3.1) — imported by
 * value rather than re-derived, so a tuning change to the silence timer
 * cannot silently drift from what this rule considers "unanswered". Mirrored
 * as a literal in migration 0017's SQL, which cannot import TypeScript. */
export const GHOST_DAYS = 30;

/** Below this unanswered rate, the employer's history says nothing (Spec 33 §3.4). */
export const LOW_RATE_THRESHOLD = 0.5;
/** At/above this rate the reason escalates to the heavier, high-severity tier. */
export const HIGH_RATE_THRESHOLD = 0.7;

/**
 * Mirrors `company_response_stats`'s return row. `null`/`undefined` means the
 * RPC withheld the row (below a k-anonymity/sample gate, or the call failed)
 * — indistinguishable from "no data" by design (Spec 33 §6).
 */
export interface EmployerResponseStats {
  decided: number;
  unanswered: number;
  users: number;
}

/**
 * Map the aggregate to a `GhostReason`, or `null` when there is nothing to
 * say. `decided === 0` cannot happen once the SQL gates have passed (they
 * require `decided >= 5`), but is guarded anyway so a malformed/absent row
 * can never divide by zero.
 */
export function employerResponseReason(
  stats: EmployerResponseStats | null | undefined,
): GhostReason | null {
  if (!stats || stats.decided <= 0) return null;

  const rate = stats.unanswered / stats.decided;
  if (rate < LOW_RATE_THRESHOLD) return null;

  if (rate >= HIGH_RATE_THRESHOLD) {
    return reasonFromCode('employer_rarely_replies', { weight: 20, severity: 'high' });
  }
  return reasonFromCode('employer_rarely_replies');
}
