/**
 * Map a raw Supabase `jobs` row into the shared `Job` domain type (Spec 04 §7,
 * "validate DB egress"). Postgres `numeric` columns arrive as strings via
 * supabase-js, so coerce the money/score fields before Zod-validating. Pure and
 * unit-tested; the Server Component that queries the DB uses this at the boundary.
 */

import { Job } from '@/types/job';

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return typeof value === 'string' ? Number(value) : (value as number);
}

/** Coerce and validate a DB row into a `Job`. Throws (→ caller 500s) on a bad shape. */
export function jobFromRow(row: Record<string, unknown>): Job {
  return Job.parse({
    ...row,
    salary_min: toNumber(row.salary_min),
    salary_max: toNumber(row.salary_max),
    ghost_score: toNumber(row.ghost_score) ?? 0,
  });
}

/** Map many rows, preserving order. */
export function jobsFromRows(rows: Record<string, unknown>[]): Job[] {
  return rows.map(jobFromRow);
}
