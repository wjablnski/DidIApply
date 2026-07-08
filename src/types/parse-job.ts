import { z } from 'zod';
import {
  ContractType,
  GhostBand,
  GhostReason,
  JobStatus,
  WorkMode,
} from './job';

/**
 * Wire contracts for `POST /api/parse-job` (Spec 02).
 *
 * Shared by the API route (validation) and, as types only, by the extension's
 * message protocol. The route implementation lands in Phase 3; the contract is
 * defined here in Phase 2 so both clients build against one source of truth.
 */

// --- Request ----------------------------------------------------------------

export const ParseJobSignals = z
  .object({
    postedDateText: z.string().optional(),
    applicantCountText: z.string().optional(),
    repostHint: z.boolean().optional(),
  })
  .partial();
export type ParseJobSignals = z.infer<typeof ParseJobSignals>;

export const ParseJobRequest = z
  .object({
    rawText: z.string().min(1).max(50_000).optional(),
    rawHtml: z.string().max(500_000).optional(),
    sourceUrl: z.url(),
    pageTitle: z.string().max(500).optional(),
    capturedAt: z.iso.datetime(),
    signals: ParseJobSignals.optional(),
    persist: z.boolean().default(true),
  })
  .refine((v) => Boolean(v.rawText) || Boolean(v.rawHtml), {
    message: 'rawText or rawHtml is required',
    path: ['rawText'],
  });
export type ParseJobRequest = z.infer<typeof ParseJobRequest>;

// --- Response ---------------------------------------------------------------

/** The extractable subset of a Job the LLM is asked to produce. */
export const ExtractedJob = z.object({
  title: z.string().min(1),
  company: z.string().min(1),
  salary_min: z.number().nonnegative().nullable(),
  salary_max: z.number().nonnegative().nullable(),
  currency: z.string().length(3).nullable(),
  work_mode: WorkMode.nullable(),
  contract_type: ContractType.nullable(),
  description: z.string().nullable(),
  url: z.url().nullable(),
});
export type ExtractedJob = z.infer<typeof ExtractedJob>;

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
  description: z.string().nullable(),
  status: JobStatus,
  url: z.url().nullable(),
  ghost_score: z.number().int().min(0).max(100),
  ghost_reasons: z.array(GhostReason),
  source_url: z.url().nullable(),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
});
export type ParsedJobPayload = z.infer<typeof ParsedJobPayload>;

export const ParseJobResponse = z.object({
  job: ParsedJobPayload,
  parsing: z.object({
    model: z.string(),
    confidence: z.number().min(0).max(1),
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
  'llm_upstream_error',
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
