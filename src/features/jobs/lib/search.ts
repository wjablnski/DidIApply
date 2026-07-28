/**
 * Board search (Spec 04 §3.5): filter jobs by title or company.
 *
 * Pure and tiny on purpose — the view calls `filterJobs` per keystroke, so all
 * the judgement (what counts as a match) lives here where it is unit-tested,
 * and the component stays presentational.
 */

import type { BoardJob } from '@/types/job';

/**
 * Fold a string for matching: lowercase, trimmed, diacritics stripped.
 *
 * The explicit `ł → l` comes first because lowercase folding turns `Ł` into `ł`
 * and NFD cannot decompose it — `ł` is a stroked letter, not a base + combining
 * mark. Every other Polish letter (ą ę ó ś ź ż ć ń) decomposes normally and is
 * caught by the `\p{M}` strip. Without this, a Polish-default product would not
 * find "Łódź" when the user types "lodz".
 */
export function normalizeForSearch(text: string): string {
  return text
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim();
}

type Searchable = Pick<BoardJob, 'title' | 'company'>;

/** Does the job match an already-normalized query? Empty query matches everything. */
export function jobMatchesQuery(job: Searchable, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  return (
    normalizeForSearch(job.title).includes(normalizedQuery) ||
    normalizeForSearch(job.company).includes(normalizedQuery)
  );
}

/**
 * The jobs matching `query`.
 *
 * Returns the input array **by reference** when the query is blank, so the
 * memoized grouping downstream sees an unchanged value and skips work.
 */
export function filterJobs(jobs: BoardJob[], query: string): BoardJob[] {
  const normalized = normalizeForSearch(query);
  if (!normalized) return jobs;
  return jobs.filter((job) => jobMatchesQuery(job, normalized));
}
