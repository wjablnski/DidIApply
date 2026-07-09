/**
 * Deterministic Ghostbuster heuristics (Spec 02 §5.1).
 *
 * The heuristic half of the hybrid ghost score: cheap, auditable, reproducible
 * rules derived from the content-script `signals` and the extracted job. The
 * LLM contributes the prose-only reasons separately; both are merged by the
 * route via `dedupeReasons`. Pure and fully unit-tested.
 */

import type { GhostReason } from '@/types/job';
import { type GhostRuleCode, reasonFromCode } from './rules';

/** A posting older than this many days is `stale_posting`. */
export const STALE_POSTING_DAYS = 30;
/** At/above this applicant count triggers `high_applicant_count`. */
export const HIGH_APPLICANT_THRESHOLD = 100;

/** Ghost codes the LLM is allowed to emit (prose/hybrid signals only). */
export const LLM_GHOST_CODES = [
  'vague_description',
  'evergreen_language',
  'data_harvest_signals',
  'reposted_frequently',
  'mismatched_company',
] as const;
export type LlmGhostCode = (typeof LLM_GHOST_CODES)[number];

const UNIT_DAYS: Record<string, number> = {
  hour: 0,
  hours: 0,
  day: 1,
  days: 1,
  week: 7,
  weeks: 7,
  month: 30,
  months: 30,
};

/**
 * Parse relative posted-date text into whole days ago.
 * "just posted"/"today" → 0, "yesterday" → 1, "3 weeks ago" → 21. Unknown → null.
 */
export function parseDaysAgo(text: string | undefined): number | null {
  if (!text) return null;
  const t = text.toLowerCase();
  if (/\b(just\s+posted|just\s+now|today)\b/.test(t)) return 0;
  if (/\byesterday\b/.test(t)) return 1;

  const match = t.match(/(\d+)\s*(hours?|days?|weeks?|months?)/);
  if (!match) return null;
  const n = Number(match[1]);
  return n * UNIT_DAYS[match[2]];
}

/** Parse an applicant-count phrase ("Over 200 applicants", "1,000+") into a number. Unknown → null. */
export function parseApplicantCount(text: string | undefined): number | null {
  if (!text) return null;
  const match = text.replace(/,/g, '').match(/\d+/);
  return match ? Number(match[0]) : null;
}

const SALARY_PATTERN =
  /[$€£]|\bzł\b|\bPLN\b|\bUSD\b|\bEUR\b|\bGBP\b|\bsalary\b|\bcompensation\b|\bwynagrodzenie\b|\d+\s*k\b|\bper\s+(year|hour|annum)\b/i;

/** Does the posting text mention any salary/compensation signal? */
export function mentionsSalary(text: string): boolean {
  return SALARY_PATTERN.test(text);
}

export interface HeuristicInput {
  signals?: {
    postedDateText?: string;
    applicantCountText?: string;
    repostHint?: boolean;
  };
  /** Whether the extracted job disclosed any salary figure. */
  hasSalaryFigure: boolean;
  /** The normalized posting text (for salary-mention fallback). */
  text: string;
}

/** Run the deterministic rules over signals + extracted job, returning matched reasons. */
export function runHeuristics(input: HeuristicInput): GhostReason[] {
  const reasons: GhostReason[] = [];
  const signals = input.signals ?? {};

  const daysAgo = parseDaysAgo(signals.postedDateText);
  if (daysAgo !== null && daysAgo > STALE_POSTING_DAYS) {
    reasons.push(reasonFromCode('stale_posting'));
  }

  const applicants = parseApplicantCount(signals.applicantCountText);
  if (applicants !== null && applicants >= HIGH_APPLICANT_THRESHOLD) {
    reasons.push(reasonFromCode('high_applicant_count'));
  }

  if (!input.hasSalaryFigure && !mentionsSalary(input.text)) {
    reasons.push(reasonFromCode('no_salary_disclosed'));
  }

  if (signals.repostHint === true) {
    reasons.push(reasonFromCode('reposted_frequently'));
  }

  return reasons;
}

/** Merge reason lists, keeping the first occurrence of each `code` (heuristic wins over LLM). */
export function dedupeReasons(...lists: GhostReason[][]): GhostReason[] {
  const seen = new Set<string>();
  const out: GhostReason[] = [];
  for (const reason of lists.flat()) {
    if (seen.has(reason.code)) continue;
    seen.add(reason.code);
    out.push(reason);
  }
  return out;
}

/** Type guard: is `code` one the LLM is permitted to emit? */
export function isLlmGhostCode(code: string): code is LlmGhostCode {
  return (LLM_GHOST_CODES as readonly string[]).includes(code);
}

/** Re-export for callers assembling reasons from codes. */
export type { GhostRuleCode };
