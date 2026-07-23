/**
 * The shared shape of "look for a duplicate before writing a row" (Spec 18 §3.3).
 *
 * Both writers — the extension's `/api/parse-job` ingress and the dashboard's
 * `createJob` Server Action — go through here, so the column list and the
 * failure behaviour are defined once. The Supabase call itself stays in the two
 * writers (both outside the unit gate); what is worth testing is the decision
 * around it, so the query arrives as an injected loader.
 */

import type { DuplicateCandidate, DuplicateMatch, DuplicateSubject } from './duplicates';
import { findDuplicate } from './duplicates';

/**
 * The columns a candidate scan reads — **never `select('*')`** (Spec 18 §3.3).
 *
 * Exported so both writers spell the query the same way. `alternate_urls` is not
 * in the spec's original list and is required: without it, re-capturing a URL
 * that was merged into a card earlier reads as a *different* URL, which is
 * exactly the condition §5 scores as a repost. The user would be told a job they
 * already merged is a ghost signal.
 */
export const DUPLICATE_CANDIDATE_COLUMNS =
  'id, title, company, url, alternate_urls, created_at, status';

/** Loads the user's existing jobs. Injected so the decision below is testable. */
export type CandidateLoader = () => Promise<DuplicateCandidate[]>;

/**
 * Find the earlier card this draft looks like, or null.
 *
 * **Never throws, and never rejects.** A duplicate check is advisory (Spec 18 §2)
 * and it runs on a path where auto-capture fires unattended during a navigation.
 * If the candidate query fails, the correct outcome is an unflagged row — the
 * job reaches the board, which is the thing that matters — not a lost capture.
 * The alternative is a matcher outage turning into data loss.
 */
export async function detectDuplicate(
  subject: DuplicateSubject,
  load: CandidateLoader,
): Promise<DuplicateMatch | null> {
  try {
    const candidates = await load();
    return findDuplicate(subject, candidates);
  } catch {
    return null;
  }
}

/**
 * The two columns a flagged row is written with.
 *
 * `null`/`null` when nothing matched, so this can be spread unconditionally into
 * an insert rather than the caller branching on it. A row that matched nothing is
 * genuinely "never flagged", which is what `null` means in the column.
 */
export function duplicateColumns(match: DuplicateMatch | null) {
  return {
    duplicate_of: match ? match.job.id : null,
    duplicate_status: match ? ('suspected' as const) : null,
  };
}
