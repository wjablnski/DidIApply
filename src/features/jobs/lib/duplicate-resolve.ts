/**
 * Resolving a duplicate suspicion (Spec 18 §4) — the judgement, kept out of the
 * Server Action so it is testable under the 85% gate.
 *
 * Three verdicts, and they are genuinely three. Two buttons that write the same
 * row would be a worse product than one button.
 */

import type { DuplicateStatus, JobStatus } from '@/types/job';
import type { JobEventType } from '@/types/timeline';
import { canMergeAway } from './duplicates';

/**
 * What the user decided about a flagged card.
 *
 * - `merge` — one job, one card. The loser is deleted, its URL is remembered on
 *   the winner. Only offered while §4 says it is lossless.
 * - `keep_both` — two real, related jobs (a senior and a mid role at one company,
 *   a re-application). The suspicion is cleared and **`duplicate_of` is kept**:
 *   the link is true and worth seeing.
 * - `not_duplicate` — the matcher was wrong. The suspicion is cleared **and the
 *   link is cut**, so nothing later re-links two jobs the user has already said
 *   are different.
 */
export const DUPLICATE_VERDICTS = ['merge', 'keep_both', 'not_duplicate'] as const;
export type DuplicateVerdict = (typeof DUPLICATE_VERDICTS)[number];

export function isDuplicateVerdict(value: unknown): value is DuplicateVerdict {
  return typeof value === 'string' && (DUPLICATE_VERDICTS as readonly string[]).includes(value);
}

/**
 * Returned by `resolveDuplicate` when a merge was asked for and §4 forbids it —
 * the newer card has history of its own, so deleting it would destroy a timeline.
 *
 * A sentinel rather than a message, for the same reason as `DUPLICATE_URL`:
 * Server Actions have no locale, and this has to reach the user in their own
 * language. The panel maps it to a catalog key.
 */
export const MERGE_BLOCKED = 'merge_blocked';

/**
 * The patch applied to the flagged (newer) card for a non-merge verdict.
 *
 * `duplicate_of` is present-and-null rather than absent for `not_duplicate`,
 * because the difference between the two verdicts *is* that field.
 */
export function dismissPatch(verdict: Exclude<DuplicateVerdict, 'merge'>): {
  duplicate_status: DuplicateStatus;
  duplicate_of?: null;
} {
  return verdict === 'not_duplicate'
    ? { duplicate_status: 'dismissed', duplicate_of: null }
    : { duplicate_status: 'dismissed' };
}

/**
 * The URLs the winner should carry after absorbing the loser.
 *
 * Everything the loser knew about where this posting lives, plus what the winner
 * already had, minus the winner's own `url` (that is not an *alternate*) and
 * minus duplicates. Sorted so the column is stable across merges and a diff in
 * the DB means something actually changed.
 */
export function mergedAlternateUrls(
  winner: { url: string | null; alternate_urls?: string[] | null },
  loser: { url: string | null; alternate_urls?: string[] | null },
): string[] {
  const all = [
    ...(winner.alternate_urls ?? []),
    ...(loser.alternate_urls ?? []),
    loser.url,
  ].filter((url): url is string => Boolean(url) && url !== winner.url);
  return [...new Set(all)].sort();
}

export interface MergeSubjects {
  winner: {
    id: string;
    url: string | null;
    alternate_urls?: string[] | null;
  };
  loser: {
    id: string;
    url: string | null;
    alternate_urls?: string[] | null;
    events: { type: JobEventType }[];
  };
}

export type MergePlan =
  | { ok: true; winnerPatch: { alternate_urls: string[]; duplicate_status: DuplicateStatus }; deleteId: string }
  | { ok: false; reason: 'has_history' | 'same_card' };

/**
 * Turn a merge request into the two writes it costs, or refuse it with a reason.
 *
 * Refusing with a *reason* rather than a bare false is the point: §4 says the UI
 * explains why merge is unavailable instead of hiding the button, and it cannot
 * explain what it was not told.
 */
export function planMerge({ winner, loser }: MergeSubjects): MergePlan {
  if (winner.id === loser.id) return { ok: false, reason: 'same_card' };
  if (!canMergeAway(loser.events)) return { ok: false, reason: 'has_history' };
  return {
    ok: true,
    winnerPatch: {
      alternate_urls: mergedAlternateUrls(winner, loser),
      duplicate_status: 'merged',
    },
    deleteId: loser.id,
  };
}

/**
 * Is this card currently asking the user a question? Drives the board marker and
 * the detail panel — `dismissed` and `merged` are answered and show nothing.
 */
export function isSuspectedDuplicate(job: {
  duplicate_of: string | null;
  duplicate_status: DuplicateStatus | null;
}): boolean {
  return job.duplicate_status === 'suspected' && job.duplicate_of !== null;
}

/** Shape the detail panel renders. `other` is null when the earlier card is gone. */
export interface DuplicateView {
  other: { id: string; title: string; company: string; status: JobStatus } | null;
  canMerge: boolean;
  /** Why merge is unavailable, when it is. */
  mergeBlockedBy: 'has_history' | 'missing_other' | null;
}

/**
 * Everything the panel needs, decided in one pure place.
 *
 * The other card can genuinely be missing: `duplicate_of` is `on delete set null`
 * at the DB level, but a board loaded a moment before the deletion still holds a
 * stale id. The panel degrades to "keep / dismiss" rather than rendering a link
 * to nothing.
 */
export function duplicateView(
  job: { duplicate_of: string | null; duplicate_status: DuplicateStatus | null },
  others: { id: string; title: string; company: string; status: JobStatus }[],
  events: { type: JobEventType }[],
): DuplicateView | null {
  if (!isSuspectedDuplicate(job)) return null;
  const other = others.find((candidate) => candidate.id === job.duplicate_of) ?? null;
  if (!other) return { other: null, canMerge: false, mergeBlockedBy: 'missing_other' };
  const canMerge = canMergeAway(events);
  return { other, canMerge, mergeBlockedBy: canMerge ? null : 'has_history' };
}
