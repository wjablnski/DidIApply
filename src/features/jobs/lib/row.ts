/**
 * Map a raw Supabase `jobs` row into the shared domain types (Spec 04 §7,
 * "validate DB egress"). Postgres `numeric` columns arrive as strings via
 * supabase-js, so coerce the money/score fields before Zod-validating. Pure and
 * unit-tested; the Server Component that queries the DB uses this at the boundary.
 *
 * Two mappers, because there are two reads (Spec 23 §3.1):
 *
 * - `jobsFromRows` → `BoardJob[]`, for the board's projected fetch, which selects
 *   every column **except** `description`.
 * - `jobFromRow` → `Job`, for a complete row.
 *
 * They are separate functions rather than one with a flag so a caller cannot get
 * the schema wrong by passing the wrong boolean: the return type is the choice.
 */

import { BoardJob, Job, JobFields } from '@/types/job';

/**
 * The column list the board's `select()` asks for: **every column except
 * `description`** (Spec 23 §3.1).
 *
 * Derived from the schema rather than written out, so there is nowhere for it to
 * drift: adding a column to `JobFields` adds it to the fetch, and the one
 * omission stays visible as an omission instead of hiding inside a 25-name
 * string. `description` is the largest column in the table and no board surface
 * renders it — the detail dialog reads it on its own (§3.3).
 */
export const BOARD_JOB_COLUMNS = Object.keys(JobFields.shape)
  .filter((column) => column !== 'description')
  .join(', ');

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return typeof value === 'string' ? Number(value) : (value as number);
}

/** The numeric coercions both mappers need. */
function coerce(row: Record<string, unknown>) {
  return {
    ...row,
    salary_min: toNumber(row.salary_min),
    salary_max: toNumber(row.salary_max),
    ghost_score: toNumber(row.ghost_score) ?? 0,
  };
}

/** Coerce and validate a complete DB row into a `Job`. Throws on a bad shape. */
export function jobFromRow(row: Record<string, unknown>): Job {
  return Job.parse(coerce(row));
}

/**
 * Coerce and validate a projected DB row into a `BoardJob`.
 *
 * `BoardJob` omits `description`, and Zod strips unknown keys, so a row that
 * *does* carry one is accepted and the field is dropped — the mapper is the
 * single place that guarantees a board row cannot smuggle a description into the
 * store, whatever the query happened to select.
 */
export function boardJobFromRow(row: Record<string, unknown>): BoardJob {
  return BoardJob.parse(coerce(row));
}

/** Map many rows for the board, preserving order. */
export function jobsFromRows(rows: Record<string, unknown>[]): BoardJob[] {
  return rows.map(boardJobFromRow);
}
