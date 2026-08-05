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

/**
 * Who authored a job row (migration 0008). Decides whether `ghost_score` means
 * anything and which fields the user may edit — see `JobUpdate` below.
 */
export const JOB_SOURCES = ['extension', 'manual'] as const;
export const JobSource = z.enum(JOB_SOURCES);
export type JobSource = z.infer<typeof JobSource>;

/**
 * A row's duplicate verdict (migration 0010, Spec 18 §4). `null` — the column's
 * default — means the row was never flagged, which is the overwhelming majority.
 *
 * `dismissed` covers **two** user answers that agree on the outcome and differ in
 * what they leave behind: "keep both, they're related" clears the suspicion but
 * keeps `duplicate_of`, while "not a duplicate" also nulls `duplicate_of`, so a
 * future re-scan does not helpfully re-link two jobs the user has already said
 * are different.
 */
export const DUPLICATE_STATUSES = ['suspected', 'dismissed', 'merged'] as const;
export const DuplicateStatus = z.enum(DUPLICATE_STATUSES);
export type DuplicateStatus = z.infer<typeof DuplicateStatus>;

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

/** `salary_max >= salary_min`, mirroring the DB CHECK. Shared by every job schema. */
const salaryOrdered = <T extends { salary_min: number | null; salary_max: number | null }>(
  value: T,
) => value.salary_max == null || value.salary_min == null || value.salary_max >= value.salary_min;
const SALARY_ISSUE = {
  message: 'salary_max must be ≥ salary_min',
  path: ['salary_max'],
};

/**
 * Every column of `public.jobs`, as a plain object schema.
 *
 * Kept unrefined so the two shapes below can be derived from it — `Job` (all of
 * it) and `BoardJob` (all of it except `description`). Prefer one of those in
 * application code; this exists to be `.omit()`ed from.
 */
export const JobFields = z.object({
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
  /**
   * The posting's full text — 391–5 231 characters per Spec 16's sampling, and
   * by far the largest column. It is the ONE field `BoardJob` drops: the board
   * never renders it, and shipping it for every card is Spec 23 §1's payload
   * problem. See `BoardJob` below for why "not loaded" is a type, not a `null`.
   */
  description: z.string().nullable(),
  status: JobStatus,
  url: z.url().nullable(),
  ghost_score: z.number().int().min(0).max(100),
  ghost_reasons: z.array(GhostReason),
  source_url: z.url().nullable(),
  /** Where the row came from. Defaulted so rows read before 0008 still parse. */
  source: JobSource.default('extension'),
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
  /**
   * The earlier card this one looks like (migration 0010, Spec 18).
   *
   * All three duplicate fields are `.default()`ed because they are read from
   * rows written before 0010 — and because `Job` parses **egress**, where a
   * missing column must degrade to "never flagged" rather than fail the whole
   * board load. None of them appear in `JobUpdate` or `ManualJobUpdate`: they
   * are written by the two ingress writers and the resolve actions, never by a
   * client edit.
   */
  duplicate_of: z.uuid().nullable().default(null),
  duplicate_status: DuplicateStatus.nullable().default(null),
  /** Other URLs this one posting was seen at; grows when a duplicate is merged in. */
  alternate_urls: z.array(z.string()).default([]),
  /**
   * Canonical grouping key from `normalizeCompany()` (migration 0017, Spec 33
   * §5) — powers the cross-user employer-response aggregate. Written by the
   * two ingress writers only; never appears in `JobUpdate`/`ManualJobUpdate`.
   */
  company_key: z.string().nullable().default(null),
  /**
   * The user's own next step for this job — an interview, a follow-up, a
   * deadline — never an event that happened (migration 0016, Spec 30 §3).
   *
   * Deliberately one column, not three typed ones: the lane (`status`) already
   * implies what kind of date this is, so a second axis would let a card carry
   * two contradictory dates and would need a rule for which one to show — the
   * same rule "derive the label from `status`" already gives for free. A day,
   * not a datetime: the product can act on a day honestly, and a timezone
   * applied to a wall-clock time the user typed is a second class of bug.
   * User-writable via `JobUpdate`/`ManualJobUpdate`.
   */
  next_action_at: z.string().nullable().default(null),
  /**
   * When the user archived this job (migration 0016, Spec 30 §4). `null` means
   * visible on the board; set means hidden from every column but still counted
   * in every metric — archiving is a **view**, never a deletion, and never
   * appears in `JobUpdate`/`ManualJobUpdate`: only the `archiveJob`/`restoreJob`
   * Server Actions may write it, so a client edit can never smuggle it in.
   */
  archived_at: z.string().nullable().default(null),
  created_at: z.string(),
  updated_at: z.string(),
});

/** A fully persisted job row (matches `public.jobs`). */
export const Job = JobFields.refine(salaryOrdered, SALARY_ISSUE);
export type Job = z.infer<typeof Job>;

/**
 * A job row as the **board** holds it: every column except `description`.
 *
 * The board — cards, columns, search, ordering, counts, analytics — reads none
 * of the posting text, and `description` is the one column large enough to
 * matter (Spec 23 §1). Dropping it from the fetch is a two-line change; the
 * reason it needs a *type* is Spec 23 §3.2:
 *
 * If "not loaded" were spelled `description: null`, the detail dialog could take
 * a store row, hand it to `ManualJobUpdate` (which **does** accept `description`)
 * and write that `null` over a real posting on the first save. Silent data loss,
 * one edit away, with nothing to catch it.
 *
 * Because the key is *absent* rather than nullable, a component that has not
 * fetched the description cannot construct a `Job` and therefore cannot submit
 * an update that clears one. The compiler enforces what a comment would only ask
 * for. The detail dialog loads the field on demand (§3.3) and works with `Job`
 * from then on.
 */
export const BoardJob = JobFields.omit({ description: true }).refine(salaryOrdered, SALARY_ISSUE);
export type BoardJob = z.infer<typeof BoardJob>;

/**
 * Fields a user may edit on an **extracted** job (`source = 'extension'`).
 *
 * Deliberately narrow: everything else on such a job is **extracted from the
 * posting** and is a record of what was published, so letting the user rewrite it
 * would corrupt the data the ghost heuristics and analytics reason about. Only
 * the two fields the user genuinely owns are editable — where the job sits in
 * their pipeline, and their own notes. Enforced here (not just in the UI) so the
 * Server Action rejects anything else. `.strict()` surfaces stray keys instead of
 * silently dropping them.
 */
export const JobUpdate = z
  .object({
    status: JobStatus,
    description: z.string().nullable(),
    // The user's own next-step date is theirs to set regardless of source —
    // it is not extracted from the posting, so the "protect published data"
    // reasoning above does not apply to it (Spec 30 §3.4).
    next_action_at: z.string().nullable(),
  })
  .partial()
  .strict();
export type JobUpdate = z.infer<typeof JobUpdate>;

/**
 * An `http(s)` URL.
 *
 * `z.url()` alone is **not enough**: it validates URL *syntax*, so it happily
 * accepts `javascript:alert(1)`. That string would then be stored and later fed
 * to `window.open()` by the card's "Open original" action — a script-execution
 * sink. The DB's `check (url ~ '^https?://')` would reject it, but only as a raw
 * constraint error after the round trip. The scheme is pinned here so the rule is
 * enforced at the boundary the user actually types into, and matches the column.
 */
const httpUrl = z.url().refine(
  (value) => {
    try {
      const { protocol } = new URL(value);
      return protocol === 'http:' || protocol === 'https:';
    } catch {
      return false;
    }
  },
  { message: 'URL must start with http:// or https://' },
);

/** The fields a manually-entered job accepts, shared by create and edit. */
const authoredFields = {
  title: z.string().trim().min(1).max(200),
  company: z.string().trim().min(1).max(200),
  status: JobStatus,
  // Nullable, not empty-string-able: '' is not a link, and the column's
  // `check (url ~ '^https?://')` would reject it as a raw constraint error.
  // Callers normalize a blank field to null before parsing.
  url: httpUrl.nullable().default(null),
  salary_min: z.number().nonnegative().nullable().default(null),
  salary_max: z.number().nonnegative().nullable().default(null),
  currency: z.string().trim().toUpperCase().length(3).nullable().default(null),
  work_mode: WorkMode.nullable().default(null),
  contract_type: ContractType.nullable().default(null),
  seniority: Seniority.nullable().default(null),
  description: z.string().nullable().default(null),
  next_action_at: z.string().nullable().default(null),
};

/**
 * A job the user typed in themselves (Spec 11 §4).
 *
 * Only `title` and `company` are required — they are the `NOT NULL` columns, and
 * the point of manual entry is capturing something in five seconds before it is
 * forgotten. A long required form defeats its own purpose.
 */
export const JobCreate = z.object(authoredFields).strict().refine(salaryOrdered, SALARY_ISSUE);
export type JobCreate = z.infer<typeof JobCreate>;

/**
 * Fields a user may edit on a job they authored (`source = 'manual'`).
 *
 * The narrowness of `JobUpdate` exists to protect *extracted* data — a record of
 * what was published. That reasoning simply does not apply when the user is the
 * source, and without this a typo in a manually-entered company name would be
 * permanent, fixable only by deleting and retyping.
 */
export const ManualJobUpdate = z
  .object(authoredFields)
  .partial()
  .strict()
  .refine(
    (v) => salaryOrdered({ salary_min: v.salary_min ?? null, salary_max: v.salary_max ?? null }),
    SALARY_ISSUE,
  );
export type ManualJobUpdate = z.infer<typeof ManualJobUpdate>;

/**
 * The schema that governs edits to a row, chosen by **where the row came from**.
 *
 * The discriminator must come from the **database**, never from the request
 * payload — otherwise a crafted call could declare itself `manual` and widen its
 * own permissions. `updateJob` loads the row's `source` first and passes it here.
 */
export function updateSchemaForSource(source: JobSource) {
  return source === 'manual' ? ManualJobUpdate : JobUpdate;
}
