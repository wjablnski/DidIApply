/**
 * Assemble the parsed job payload (Spec 02 §6, "score/band" step).
 *
 * Pure: score the deterministic heuristic reasons, shape the response payload +
 * DB insert, and derive non-fatal warnings. No I/O — the route does the Supabase
 * calls around this. Extraction already happened client-side (the draft is the
 * input); there is no LLM.
 */

import type { GhostReason } from '@/types/job';
import type { ExtractedJobDraft, ExtractorKind, ParsedJobPayload } from '@/types/parse-job';
import { summarizeGhost, type GhostSummary } from '@/features/ghostbuster/rules';
import { dedupeReasons } from '@/features/ghostbuster/heuristics';
import { normalizeCompany } from '@/features/jobs/lib/duplicates';

function isHttpUrl(url: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * The URL the row will be saved under: the posting's own canonical link when it
 * published a usable one, else the page it was captured from.
 *
 * Exported because the duplicate check (Spec 18) has to run *before* the payload
 * is assembled — it feeds `runHeuristics` — and it must ask about the same URL
 * the insert will actually carry. Recomputing that rule at the call site is how
 * the two quietly drift apart.
 */
export function resolveJobUrl(extractedUrl: string | null, sourceUrl: string): string {
  return isHttpUrl(extractedUrl) ? extractedUrl : sourceUrl;
}

/** Non-fatal notes about extraction gaps, surfaced in the dashboard. */
export function draftWarnings(extracted: ExtractedJobDraft, extractor: ExtractorKind): string[] {
  const warnings: string[] = [];
  if (extractor === 'adapter') {
    warnings.push('Structured data (JSON-LD) unavailable; used a site adapter.');
  }
  if (extracted.salary_min === null && extracted.salary_max === null) {
    warnings.push('No salary found in the posting.');
  }
  if (!extracted.description || !extracted.description.trim()) {
    warnings.push('No description extracted.');
  }
  return warnings;
}

export interface AssembleInput {
  extracted: ExtractedJobDraft;
  extractor: ExtractorKind;
  heuristicReasons: GhostReason[];
  sourceUrl: string;
  /** Capture was triggered by an Apply click → record it as applied, not saved. */
  applied?: boolean;
  /** Injectable clock so the applied stamp is deterministic in tests. */
  now?: () => Date;
}

export interface AssembledJob {
  /** Draft payload (no id/user_id/timestamps until persisted). */
  payload: ParsedJobPayload;
  ghost: GhostSummary;
  warnings: string[];
}

/** Score reasons and build the draft `ParsedJobPayload` + warnings. */
export function assembleParsedJob(input: AssembleInput): AssembledJob {
  const reasons = dedupeReasons(input.heuristicReasons);
  const ghost = summarizeGhost(reasons);
  const url = resolveJobUrl(input.extracted.url, input.sourceUrl);

  const payload: ParsedJobPayload = {
    title: input.extracted.title,
    company: input.extracted.company,
    salary_min: input.extracted.salary_min,
    salary_max: input.extracted.salary_max,
    currency: input.extracted.currency,
    work_mode: input.extracted.work_mode,
    contract_type: input.extracted.contract_type,
    seniority: input.extracted.seniority,
    description: input.extracted.description,
    status: input.applied ? 'applied' : 'saved',
    url,
    ghost_score: ghost.score,
    ghost_reasons: ghost.reasons,
    source_url: input.sourceUrl,
    applied_at: input.applied ? (input.now ?? (() => new Date()))().toISOString() : null,
  };

  return { payload, ghost, warnings: draftWarnings(input.extracted, input.extractor) };
}

/**
 * Shape a draft payload into a `public.jobs` insert row scoped to the user.
 *
 * `duplicate` carries the two Spec 18 §4 columns, already shaped by
 * `duplicateColumns` — spread rather than branched on, because "matched nothing"
 * is a pair of nulls and not an absence.
 */
export function toJobInsert(
  payload: ParsedJobPayload,
  userId: string,
  duplicate: { duplicate_of: string | null; duplicate_status: 'suspected' | null } = {
    duplicate_of: null,
    duplicate_status: null,
  },
) {
  return {
    user_id: userId,
    ...duplicate,
    title: payload.title,
    company: payload.company,
    company_key: normalizeCompany(payload.company),
    salary_min: payload.salary_min,
    salary_max: payload.salary_max,
    currency: payload.currency,
    work_mode: payload.work_mode,
    contract_type: payload.contract_type,
    seniority: payload.seniority,
    description: payload.description,
    status: payload.status,
    url: payload.url,
    ghost_score: payload.ghost_score,
    ghost_reasons: payload.ghost_reasons,
    source_url: payload.source_url,
    applied_at: payload.applied_at,
  };
}
