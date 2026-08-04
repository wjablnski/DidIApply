import { JOB_STATUSES, type BoardJob, type JobStatus } from '@/types/job';
import { compareForBoard } from './ordering';

/** A Kanban column: a status plus the jobs currently in it. */
export interface BoardColumn {
  status: JobStatus;
  jobs: BoardJob[];
}

/**
 * Group jobs into Kanban columns in canonical board order (Spec 04 §3.1).
 * Every status column is always present, even when empty.
 *
 * Within a column, cards are ordered by the shared scale in `./ordering`: a
 * manually placed card uses its stored `position`, and one that has never been
 * dragged falls back to `-created_at`, which is the newest-first order the board
 * has always had.
 *
 * Deliberately **not** archive-aware: analytics (`analytics/stats.ts`'s
 * `pipelineFunnel`) calls this over the same job list the board does, and Spec
 * 30 §4.1 requires archiving to change no metric. Hiding archived jobs from the
 * visible columns is the board's job, done by filtering the list *before* it
 * reaches this function — see `isArchived` and `archivedCountByStatus` below.
 */
export function groupJobsByStatus(jobs: BoardJob[]): BoardColumn[] {
  const byStatus = new Map<JobStatus, BoardJob[]>();
  for (const status of JOB_STATUSES) byStatus.set(status, []);
  for (const job of jobs) byStatus.get(job.status)?.push(job);

  for (const status of JOB_STATUSES) {
    byStatus.get(status)!.sort(compareForBoard);
  }

  return JOB_STATUSES.map((status) => ({ status, jobs: byStatus.get(status)! }));
}

/**
 * Count of jobs per status (for column header badges).
 *
 * Same caveat as `groupJobsByStatus`: not archive-aware on purpose, because
 * `analytics/stats.ts` shares this function and must keep counting archived
 * rows.
 */
export function countByStatus(jobs: BoardJob[]): Record<JobStatus, number> {
  const counts = Object.fromEntries(
    JOB_STATUSES.map((s) => [s, 0]),
  ) as Record<JobStatus, number>;
  for (const job of jobs) counts[job.status] += 1;
  return counts;
}

/** Has this job been archived (Spec 30 §4)? */
export function isArchived(job: BoardJob): boolean {
  return job.archived_at != null;
}

/** Count of *archived* jobs per status, for the column's one-click reveal affordance (Spec 30 §4.3). */
export function archivedCountByStatus(jobs: BoardJob[]): Record<JobStatus, number> {
  return countByStatus(jobs.filter(isArchived));
}

/**
 * Format a monetary amount for display (Spec 04 §3.3). Uses the currency style
 * when a valid ISO code is present, falling back to a plain grouped number with
 * the code appended. Whole units only — salaries don't need cents.
 */
export function formatMoney(amount: number, currency: string | null, locale = 'en-US'): string {
  if (currency) {
    try {
      return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        maximumFractionDigits: 0,
      }).format(amount);
    } catch {
      return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(amount)} ${currency}`;
    }
  }
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(amount);
}

/**
 * Does moving a job from `from` to `to` deserve a celebration?
 *
 * Only landing on `offer`, and only from somewhere else — re-dropping a card
 * that is already in Offer (or a no-op move) must not re-fire it, or the moment
 * stops meaning anything. `from` is null when the previous status is unknown,
 * which still counts as arriving.
 */
export function isOfferWin(from: JobStatus | null | undefined, to: JobStatus): boolean {
  return to === 'offer' && from !== 'offer';
}
