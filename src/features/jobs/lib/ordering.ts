/**
 * Board ordering (Spec 04 §3.4a) — **append-only**.
 *
 * A dropped card always lands at the **end** of its column; there is no dropping
 * between cards or at the top. Choosing an exact slot was built (fractional
 * midpoints + a live reorder preview) and removed: the mid-column preview fought
 * the sortable's own displacement and kept mis-landing cards, and slot-picking is
 * not a decision this board needs. One drop target per column deletes the whole
 * class of bugs.
 *
 * What remains is a **single comparable scale**: a card that has been moved
 * carries a stored `position`; one that never has sorts at `-created_at`, which
 * is the newest-first order the board has always shown. New captures therefore
 * appear at the top, and every card the user has placed stays where it was put —
 * at the end of whichever column received it last.
 *
 * `jobs.position` (migration 0005) stays load-bearing under this model: without
 * it, a dropped card would visually land at the end and then jump back to its
 * date-sorted spot on the next background refresh.
 */

import type { BoardJob } from '@/types/job';

type Ordered = Pick<BoardJob, 'position' | 'created_at'>;

/** Where a job sits on the shared ordering scale (ascending = higher in the column). */
export function effectivePosition(job: Ordered): number {
  if (job.position != null && Number.isFinite(job.position)) return job.position;

  const created = Date.parse(job.created_at);
  // Negated so newer (larger timestamp) sorts first, matching the board's
  // historical order. An unparseable date sorts to the very top, not a throw.
  return Number.isNaN(created) ? Number.NEGATIVE_INFINITY : -created;
}

/** Ascending by effective position; ties broken by id so the order is total. */
export function compareForBoard(a: BoardJob, b: BoardJob): number {
  const delta = effectivePosition(a) - effectivePosition(b);
  return delta !== 0 ? delta : a.id.localeCompare(b.id);
}

/**
 * The stored position for a card dropped at the end of a column.
 *
 * `column` is the destination's cards **excluding** the card being moved. `+1`
 * rather than a fraction: appends never need to squeeze between neighbours, so
 * successive drops simply count upwards and stay strictly ordered forever.
 */
export function appendPosition(column: ReadonlyArray<Ordered>): number {
  if (column.length === 0) return 0;
  const max = Math.max(...column.map(effectivePosition));
  // All-unparseable dates give -Infinity; 0 still sorts after them.
  return Number.isFinite(max) ? max + 1 : 0;
}

/**
 * Is `job` already ordered after every card in `others`?
 *
 * The no-op guard for a same-column drop: dragging the bottom card to the bottom
 * of its own column should not write anything.
 */
export function isLastInColumn(job: BoardJob, others: ReadonlyArray<BoardJob>): boolean {
  return others.every((other) => compareForBoard(other, job) < 0);
}
