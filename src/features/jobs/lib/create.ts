/**
 * Manual job entry (Spec 11) — the judgement, kept out of the Server Action.
 *
 * Server Actions need a live session and are excluded from the unit gate, which
 * is exactly why anything worth testing lives here instead: the insert mapping,
 * the `applied_at` invariant, and the sentinel the UI translates.
 */

import type { JobCreate } from '@/types/job';
import { normalizeCompany } from '@/features/jobs/lib/duplicates';

/**
 * Returned by `createJob` when the URL is already on the user's board.
 *
 * A sentinel rather than a message, because Server Actions have no locale and
 * this must reach the user in Polish or English. The dialog maps it to a catalog
 * key; anything else is treated as an unexpected failure.
 */
export const DUPLICATE_URL = 'duplicate_url';

/** A blank form field arrives as `''`; the DB wants `NULL`, not an empty string. */
function emptyToNull(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * Map a validated `JobCreate` onto a `jobs` row.
 *
 * Two things this decides that the schema cannot:
 *
 * 1. **`ghost_score` is 0 with no reasons, and `source` is `'manual'`.** The
 *    heuristics score *posting* signals — age, applicant counts, repost markers —
 *    and a hand-typed job has none of them. Running them anyway yields 0, which
 *    the badge would render as "Clear": the app claiming it checked the posting
 *    and found it trustworthy when it checked nothing. `source` is what lets the
 *    badge say *not assessed* instead.
 * 2. **`applied_at` is stamped when the job is created already in `applied`.**
 *    A job in `applied` must always have that timestamp — the silence timer
 *    (Spec 10) and the analytics still to come both depend on the invariant, and
 *    a row created straight into the column would otherwise be the one hole in it.
 *    `status_changed_at` needs no help: its column default is `now()`.
 *
 * `duplicate` carries the Spec 18 §4 columns for a fuzzy match. Note that this
 * does **not** contradict point 1: a duplicate suspicion is bookkeeping about the
 * user's own board, not an assessment of the posting, so a flagged manual job
 * still scores 0 and still reads *not assessed*.
 */
export function toCreateInsert(
  payload: JobCreate,
  userId: string,
  now: Date = new Date(),
  duplicate: { duplicate_of: string | null; duplicate_status: 'suspected' | null } = {
    duplicate_of: null,
    duplicate_status: null,
  },
) {
  return {
    user_id: userId,
    ...duplicate,
    title: payload.title.trim(),
    company: payload.company.trim(),
    company_key: normalizeCompany(payload.company.trim()),
    salary_min: payload.salary_min,
    salary_max: payload.salary_max,
    currency: emptyToNull(payload.currency),
    work_mode: payload.work_mode,
    contract_type: payload.contract_type,
    seniority: payload.seniority,
    description: emptyToNull(payload.description),
    status: payload.status,
    url: emptyToNull(payload.url),
    ghost_score: 0,
    ghost_reasons: [],
    source: 'manual' as const,
    source_url: null,
    applied_at: payload.status === 'applied' ? now.toISOString() : null,
  };
}
