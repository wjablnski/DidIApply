/**
 * The next-action date (Spec 30 §3) — a future intention the user set, never an
 * event that happened, and therefore never written to `job_events` (Spec 13).
 *
 * Two pure, `now`-injected concerns live here:
 *
 *   1. `nextActionKind` — what a date on this card MEANS, derived from `status`
 *      rather than a second column, because the lane already implies the kind
 *      (an `interviewing` job with a date has an interview; an `applied` job
 *      has a follow-up). `null` means the field is not offered at all — there
 *      is no honest reading of a date on a `rejected` or `ghosted` job.
 *
 *   2. `daysUntilNextAction` — the relative day count the card and dialog
 *      render ("today" / "in 3 days" / "3 days ago"). It reuses Spec 24's
 *      `dayKey` so the comparison happens in the VIEWER's calendar day, not the
 *      host's, and diffs two day-keys as UTC pseudo-instants of a calendar
 *      date (the same trick `shiftDayKey` uses to step one) rather than
 *      subtracting real instants — which is what keeps a spring-forward day
 *      from silently becoming a 23-hour "1 day" that rounds to zero.
 */

import type { JobStatus } from '@/types/job';
import { dayKey } from '@/lib/timezone';

export type NextActionKind = 'deadline' | 'follow_up' | 'interview' | 'decision';

/**
 * Status → what a next-action date on that card means. Not a `Record` over
 * every `JobStatus`: a lookup table would force the compiler to reject a
 * status left out, but the honest answer for `rejected`/`ghosted` is "no
 * reading", not a value — so exhaustiveness is enforced by a test iterating
 * `JOB_STATUSES` instead (Spec 22 §5.4's construction), which fails on a new
 * status until someone decides what it means here.
 */
const NEXT_ACTION_KIND_BY_STATUS: Partial<Record<JobStatus, NextActionKind>> = {
  saved: 'deadline',
  applied: 'follow_up',
  interviewing: 'interview',
  offer: 'decision',
};

/** What a next-action date means for this lane, or `null` if the field is not offered there. */
export function nextActionKind(status: JobStatus): NextActionKind | null {
  return NEXT_ACTION_KIND_BY_STATUS[status] ?? null;
}

/** Is a next-action date offered as an input at all in this lane? */
export function offersNextAction(status: JobStatus): boolean {
  return nextActionKind(status) !== null;
}

function keyToUtcMs(key: string): number {
  return Date.parse(`${key}T00:00:00Z`);
}

/**
 * Whole calendar days from "today" (in `timeZone`, at instant `now`) to
 * `dateStr`'s calendar day. `0` is today, positive is future, negative is
 * past. `null` when either date cannot be resolved to a real day.
 */
export function daysUntilNextAction(dateStr: string, now: number, timeZone: string): number | null {
  const targetKey = dayKey(dateStr, timeZone);
  const todayKey = dayKey(now, timeZone);
  if (targetKey === '' || todayKey === '') return null;

  const targetMs = keyToUtcMs(targetKey);
  const todayMs = keyToUtcMs(todayKey);
  if (!Number.isFinite(targetMs) || !Number.isFinite(todayMs)) return null;

  return Math.round((targetMs - todayMs) / 86_400_000);
}

/** Is this offset in the past — i.e. does the date earn the "overdue" weight (§3.3), never a colour? */
export function isOverdue(days: number): boolean {
  return days < 0;
}
