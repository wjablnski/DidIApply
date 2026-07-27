import { z } from 'zod';
import {
  ContractType,
  GhostBand,
  GhostReason,
  JobStatus,
  Seniority,
  WorkMode,
} from './job';

/**
 * Wire contracts for `POST /api/parse-job` (Spec 02).
 *
 * Shared by the API route (validation) and the extension: the extension extracts
 * an `ExtractedJobDraft` client-side (JSON-LD → per-site adapter) and POSTs it;
 * the route validates, scores (deterministic heuristics), and persists. No LLM,
 * no raw page body on the wire.
 */

// --- Extractor -------------------------------------------------------------

/** Which deterministic tier produced the draft (observability). */
export const ExtractorKind = z.enum(['json-ld', 'adapter']);
export type ExtractorKind = z.infer<typeof ExtractorKind>;

// --- Extracted draft --------------------------------------------------------

/**
 * The structured job draft the extension produces on the page. `title`/`company`
 * are mandatory (the extension does not offer to save without them); everything
 * else is nullable — a partial, honest draft (never invented data).
 */
export const ExtractedJobDraft = z.object({
  title: z.string().min(1),
  company: z.string().min(1),
  salary_min: z.number().nonnegative().nullable(),
  salary_max: z.number().nonnegative().nullable(),
  currency: z.string().length(3).nullable(),
  work_mode: WorkMode.nullable(),
  contract_type: ContractType.nullable(),
  /** Defaulted so drafts from pre-0003 extension bundles still validate. */
  seniority: Seniority.nullable().default(null),
  description: z.string().nullable(),
  url: z.url().nullable(),
  postedAt: z.iso.datetime().nullable(), // JSON-LD `datePosted`
  validThrough: z.iso.datetime().nullable(), // JSON-LD `validThrough`
});
export type ExtractedJobDraft = z.infer<typeof ExtractedJobDraft>;

// `jobCompleteness` lives in ./completeness (zod-free) so the injected content
// script can compute it without pulling zod into the page bundle.

// --- Request ----------------------------------------------------------------

export const ParseJobSignals = z
  .object({
    postedDateText: z.string().optional(),
    applicantCountText: z.string().optional(),
    repostHint: z.boolean().optional(),
  })
  .partial();
export type ParseJobSignals = z.infer<typeof ParseJobSignals>;

export const ParseJobRequest = z.object({
  extracted: ExtractedJobDraft,
  extractor: ExtractorKind,
  completeness: z.number().min(0).max(1),
  sourceUrl: z.url(),
  pageTitle: z.string().max(500).optional(),
  capturedAt: z.iso.datetime(),
  signals: ParseJobSignals.optional(),
  persist: z.boolean().default(true),
  /**
   * The capture was triggered by the user clicking Apply, so the job is recorded
   * as `applied` with an `applied_at` stamp rather than merely `saved`.
   */
  applied: z.boolean().default(false),
  /**
   * The extension build that produced this draft (Spec 21 §4). Optional and
   * back-compatible by construction: a build from before Spec 21 sends nothing,
   * the server reads `undefined`, and Spec 20 records `ext_version: null`. It is
   * recorded, never trusted — a self-reported diagnostic that gates nothing and
   * is used in no security decision. Length-capped so it cannot be a
   * storage-abuse vector; otherwise taken as-is.
   */
  extensionVersion: z.string().max(32).optional(),
});
export type ParseJobRequest = z.infer<typeof ParseJobRequest>;

// --- Response ---------------------------------------------------------------

/**
 * The job payload returned by the endpoint. `id`/`user_id`/timestamps are present
 * only when the job was persisted (`persist === true`); otherwise it is a draft.
 */
export const ParsedJobPayload = z.object({
  id: z.uuid().optional(),
  user_id: z.uuid().optional(),
  title: z.string().min(1),
  company: z.string().min(1),
  salary_min: z.number().nonnegative().nullable(),
  salary_max: z.number().nonnegative().nullable(),
  currency: z.string().length(3).nullable(),
  work_mode: WorkMode.nullable(),
  contract_type: ContractType.nullable(),
  seniority: Seniority.nullable().default(null),
  description: z.string().nullable(),
  status: JobStatus,
  url: z.url().nullable(),
  ghost_score: z.number().int().min(0).max(100),
  ghost_reasons: z.array(GhostReason),
  source_url: z.url().nullable(),
  applied_at: z.string().nullable().default(null),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
});
export type ParsedJobPayload = z.infer<typeof ParsedJobPayload>;

export const ParseJobResponse = z.object({
  job: ParsedJobPayload,
  parsing: z.object({
    extractor: ExtractorKind,
    completeness: z.number().min(0).max(1),
    warnings: z.array(z.string()),
  }),
  ghost: z.object({
    score: z.number().int().min(0).max(100),
    band: GhostBand,
    reasons: z.array(GhostReason),
  }),
});
export type ParseJobResponse = z.infer<typeof ParseJobResponse>;

// --- Error envelope ---------------------------------------------------------

export const API_ERROR_CODES = [
  'invalid_request',
  'unauthenticated',
  'duplicate_job',
  'unparseable_content',
  'rate_limited',
  'internal_error',
] as const;
export const ApiErrorCode = z.enum(API_ERROR_CODES);
export type ApiErrorCode = z.infer<typeof ApiErrorCode>;

export const ApiError = z.object({
  error: z.object({
    code: ApiErrorCode,
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof ApiError>;
