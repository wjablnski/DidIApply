/**
 * Assemble the parsed job payload (Spec 02 §6, step "merge → score/band").
 *
 * Pure: merge deterministic heuristic reasons with the LLM's prose signals,
 * compute the ghost score/band, and shape the response payload + DB insert.
 * No I/O — the route does the OpenAI and Supabase calls around this.
 */

import type { GhostReason } from '@/types/job';
import type { ParsedJobPayload } from '@/types/parse-job';
import { GHOST_RULES, reasonFromCode, summarizeGhost, type GhostSummary } from '@/features/ghostbuster/rules';
import { dedupeReasons } from '@/features/ghostbuster/heuristics';
import type { LlmJobExtraction } from './extraction';

const NOTE_MAX = 100;

function isHttpUrl(url: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Turn the LLM's ghost signals into canonical reasons, folding notes into the label. */
export function llmReasons(extraction: LlmJobExtraction): GhostReason[] {
  return extraction.ghost_signals.map((signal) => {
    const note = signal.note.trim().slice(0, NOTE_MAX);
    const label = note ? `${GHOST_RULES[signal.code].label} — ${note}` : undefined;
    return reasonFromCode(signal.code, label ? { label } : {});
  });
}

export interface AssembleInput {
  extraction: LlmJobExtraction;
  heuristicReasons: GhostReason[];
  sourceUrl: string;
}

export interface AssembledJob {
  /** Draft payload (no id/user_id/timestamps until persisted). */
  payload: ParsedJobPayload;
  ghost: GhostSummary;
  parsing: { confidence: number; warnings: string[] };
}

/** Merge reasons, score, and build the draft `ParsedJobPayload` + parsing metadata. */
export function assembleParsedJob(input: AssembleInput): AssembledJob {
  const reasons = dedupeReasons(input.heuristicReasons, llmReasons(input.extraction));
  const ghost = summarizeGhost(reasons);
  const url = isHttpUrl(input.extraction.url) ? input.extraction.url : input.sourceUrl;

  const payload: ParsedJobPayload = {
    title: input.extraction.title,
    company: input.extraction.company,
    salary_min: input.extraction.salary_min,
    salary_max: input.extraction.salary_max,
    currency: input.extraction.currency,
    work_mode: input.extraction.work_mode,
    contract_type: input.extraction.contract_type,
    description: input.extraction.description,
    status: 'saved',
    url,
    ghost_score: ghost.score,
    ghost_reasons: ghost.reasons,
    source_url: input.sourceUrl,
  };

  return {
    payload,
    ghost,
    parsing: { confidence: input.extraction.confidence, warnings: input.extraction.warnings },
  };
}

/** Shape a draft payload into a `public.jobs` insert row scoped to the user. */
export function toJobInsert(payload: ParsedJobPayload, userId: string) {
  return {
    user_id: userId,
    title: payload.title,
    company: payload.company,
    salary_min: payload.salary_min,
    salary_max: payload.salary_max,
    currency: payload.currency,
    work_mode: payload.work_mode,
    contract_type: payload.contract_type,
    description: payload.description,
    status: payload.status,
    url: payload.url,
    ghost_score: payload.ghost_score,
    ghost_reasons: payload.ghost_reasons,
    source_url: payload.source_url,
  };
}
