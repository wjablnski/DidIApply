/**
 * Manual card ordering on the board (Spec 04 §3.4, Phase 12).
 *
 * Dropping a card *between* two others only means something if the position
 * survives a refresh, so `jobs.position` stores it. The tricky part is that most
 * rows have no position — they have never been dragged — and the board has always
 * shown newest first.
 *
 * The trick is a **single comparable scale**: a job with no stored position is
 * treated as sitting at `-created_at`, so newer rows sort first exactly as
 * before, while any stored position is authoritative. No backfill migration, no
 * two-tier sort, and the first drag in a column interleaves correctly with cards
 * that have never been touched.
 *
 * Positions are fractional on purpose: inserting between two neighbours is their
 * midpoint, so a drop writes **one row** instead of renumbering the column.
 */

import type { Job } from '@/types/job';

/** Where a job sits on the shared ordering scale (ascending = higher in the column). */
export function effectivePosition(job: Pick<Job, 'position' | 'created_at'>): number {
  if (job.position != null && Number.isFinite(job.position)) return job.position;

  const created = Date.parse(job.created_at);
  // Negated so newer (larger timestamp) sorts first, matching the pre-Phase-12
  // board. An unparseable date sorts to the very top rather than throwing.
  return Number.isNaN(created) ? Number.NEGATIVE_INFINITY : -created;
}

/** Ascending by effective position; ties broken by id so the order is total. */
export function compareForBoard(a: Job, b: Job): number {
  const delta = effectivePosition(a) - effectivePosition(b);
  return delta !== 0 ? delta : a.id.localeCompare(b.id);
}

/**
 * The position value for a card dropped between `before` and `after`.
 *
 * `null` on either side means "the end of the column". The gaps are wide enough
 * that dropping at an end repeatedly does not creep toward a neighbour.
 */
export function positionBetween(before: number | null, after: number | null): number {
  if (before == null && after == null) return 0;
  if (before == null) return after! - 1;
  if (after == null) return before + 1;
  return (before + after) / 2;
}

/**
 * Compute the stored position for `jobs[toIndex]` in a column that already
 * excludes the dragged card.
 *
 * `neighbours` is the destination column's cards in display order, *without* the
 * card being moved; `toIndex` is where it should land among them.
 */
export function positionForDrop(neighbours: Job[], toIndex: number): number {
  const index = Math.max(0, Math.min(toIndex, neighbours.length));
  const before = index > 0 ? effectivePosition(neighbours[index - 1]) : null;
  const after = index < neighbours.length ? effectivePosition(neighbours[index]) : null;
  return positionBetween(before, after);
}

/**
 * Move `activeId` to `toIndex` of `toStatus` in a map of column → ordered ids.
 *
 * Pure, so the drag preview (which reorders on every pointer move, before
 * anything is persisted) is testable without a DOM. Returns the input untouched
 * when the id is not present.
 */
export function moveIdBetweenColumns<S extends string>(
  columns: Record<S, string[]>,
  activeId: string,
  toStatus: S,
  toIndex: number,
): Record<S, string[]> {
  const next = {} as Record<S, string[]>;
  let found = false;

  for (const key of Object.keys(columns) as S[]) {
    const without = columns[key].filter((id) => {
      const hit = id === activeId;
      if (hit) found = true;
      return !hit;
    });
    next[key] = without;
  }
  if (!found) return columns;

  const target = next[toStatus];
  const index = Math.max(0, Math.min(toIndex, target.length));
  target.splice(index, 0, activeId);
  return next;
}
