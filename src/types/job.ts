import { z } from 'zod';

/**
 * Shared domain types for a tracked job application.
 *
 * This module is the SINGLE SOURCE OF TRUTH for the `Job` shape and its enums.
 * It is imported by the API route handlers, the dashboard, and (types only) the
 * extension. It must stay 1:1 with the Supabase schema in
 * `docs/specs/01-database-schema.md` and `supabase/migrations`.
 */

// --- Enums (mirror the Postgres enums) ---------------------------------------

export const WORK_MODES = ['remote', 'hybrid', 'on_site'] as const;
export const WorkMode = z.enum(WORK_MODES);
export type WorkMode = z.infer<typeof WorkMode>;

export const CONTRACT_TYPES = [
  'full_time',
  'part_time',
  'contract',
  'internship',
  'temporary',
] as const;
export const ContractType = z.enum(CONTRACT_TYPES);
export type ContractType = z.infer<typeof ContractType>;

/**
 * Experience level, normalized across boards: justjoin's Intern…C-level,
 * pracuj.pl's praktykant…dyrektor, LinkedIn's Internship…Executive.
 * `lead` absorbs everything above senior (expert/manager/director/C-level).
 */
export const SENIORITIES = ['intern', 'junior', 'mid', 'senior', 'lead'] as const;
export const Seniority = z.enum(SENIORITIES);
export type Seniority = z.infer<typeof Seniority>;

/** Kanban columns, in board order. */
export const JOB_STATUSES = [
  'saved',
  'applied',
  'interviewing',
  'offer',
  'rejected',
  'ghosted',
] as const;
export const JobStatus = z.enum(JOB_STATUSES);
export type JobStatus = z.infer<typeof JobStatus>;

// --- Ghostbuster ------------------------------------------------------------

export const GhostSeverity = z.enum(['low', 'medium', 'high']);
export type GhostSeverity = z.infer<typeof GhostSeverity>;

/** A single auditable reason contributing to `ghost_score`. See Spec 02 §5.1. */
export const GhostReason = z.object({
  code: z.string(),
  label: z.string(),
  weight: z.number().int().min(0).max(100),
  severity: GhostSeverity,
});
export type GhostReason = z.infer<typeof GhostReason>;

export const GHOST_BANDS = ['clear', 'caution', 'high_risk'] as const;
export const GhostBand = z.enum(GHOST_BANDS);
export type GhostBand = z.infer<typeof GhostBand>;

/** Map a 0–100 ghost score to its risk band (thresholds per Spec 02 §5.1). */
export function ghostBand(score: number): GhostBand {
  if (score >= 60) return 'high_risk';
  if (score >= 30) return 'caution';
  return 'clear';
}

// --- Job --------------------------------------------------------------------

/** A fully persisted job row (matches `public.jobs`). */
export const Job = z
  .object({
    id: z.uuid(),
    user_id: z.uuid(),
    title: z.string().min(1),
    company: z.string().min(1),
    salary_min: z.number().nonnegative().nullable(),
    salary_max: z.number().nonnegative().nullable(),
    currency: z.string().length(3).nullable(),
    work_mode: WorkMode.nullable(),
    contract_type: ContractType.nullable(),
    /** Defaulted so rows persisted before migration 0003 still parse. */
    seniority: Seniority.nullable().default(null),
    description: z.string().nullable(),
    status: JobStatus,
    url: z.url().nullable(),
    ghost_score: z.number().int().min(0).max(100),
    ghost_reasons: z.array(GhostReason),
    source_url: z.url().nullable(),
    /** When the user applied; null until the job first enters `applied`. */
    applied_at: z.string().nullable().default(null),
    /**
     * When the job last entered its current status (migration 0006). Drives the
     * derived silence timer — see `features/jobs/lib/silence.ts`.
     *
     * Distinct from both neighbours on purpose: `applied_at` is stamped once and
     * never moves, so it would report weeks of silence the day after a successful
     * interview; `updated_at` moves on any edit, so a typo fix would reset the
     * clock. Defaulted to `created_at` for rows read before the backfill lands.
     */
    status_changed_at: z.string().nullable().default(null),
    /**
     * Manual board order within a status column (migration 0005). Null means the
     * card has never been dragged and sorts by `-created_at` on the same scale —
     * see `features/jobs/lib/ordering.ts`.
     */
    position: z.number().nullable().default(null),
    created_at: z.string(),
    updated_at: z.string(),
  })
  .refine(
    (j) =>
      j.salary_max == null || j.salary_min == null || j.salary_max >= j.salary_min,
    { message: 'salary_max must be ≥ salary_min', path: ['salary_max'] },
  );
export type Job = z.infer<typeof Job>;

/**
 * Fields a user may edit from the dashboard detail dialog.
 *
 * Deliberately narrow: everything else on a job is **extracted from the posting**
 * and is a record of what was published, so letting the user rewrite it would
 * corrupt the data the ghost heuristics and analytics reason about. Only the two
 * fields the user genuinely owns are editable — where the job sits in their
 * pipeline, and their own notes. Enforced here (not just in the UI) so the Server
 * Action rejects anything else. `.strict()` surfaces stray keys instead of
 * silently dropping them.
 */
export const JobUpdate = z
  .object({
    status: JobStatus,
    description: z.string().nullable(),
  })
  .partial()
  .strict();
export type JobUpdate = z.infer<typeof JobUpdate>;
