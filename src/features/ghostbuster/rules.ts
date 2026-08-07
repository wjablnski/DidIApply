import { GhostBand, GhostReason, GhostSeverity, ghostBand } from '@/types/job';
import type { z } from 'zod';

/**
 * Canonical Ghostbuster reason registry — the single source of truth for
 * `ghost_reasons.code` and their default weights (Spec 02 §5.1). Weights are
 * tunable here without touching the `/api/parse-job` route.
 */

export const GHOST_RULE_CODES = [
  'stale_posting',
  'expired_posting',
  'reposted_frequently',
  'high_applicant_count',
  'no_salary_disclosed',
  'vague_description',
  'evergreen_language',
  'data_harvest_signals',
  'mismatched_company',
  'employer_rarely_replies',
] as const;

export type GhostRuleCode = (typeof GHOST_RULE_CODES)[number];

/**
 * Is this a code the UI has a translation for?
 *
 * Reasons are persisted with their English `label`, so a row saved before a rule
 * existed — or by a newer deployment — can carry a code this build has never
 * heard of. Callers fall back to the stored label in that case rather than
 * rendering a raw key.
 */
export function isGhostRuleCode(code: string): code is GhostRuleCode {
  return (GHOST_RULE_CODES as readonly string[]).includes(code);
}

type Severity = z.infer<typeof GhostSeverity>;

/** All signals are now deterministic: `date` (real JSON-LD dates), `text` (keyword/length checks on the description), or other `heuristic`. */
export interface GhostRuleDef {
  code: GhostRuleCode;
  label: string;
  weight: number;
  severity: Severity;
  source: 'heuristic' | 'text' | 'date';
}

export const GHOST_RULES: Record<GhostRuleCode, GhostRuleDef> = {
  stale_posting: { code: 'stale_posting', label: 'Posted over 30 days ago', weight: 20, severity: 'medium', source: 'date' },
  expired_posting: { code: 'expired_posting', label: 'Posting has expired', weight: 25, severity: 'high', source: 'date' },
  reposted_frequently: { code: 'reposted_frequently', label: 'Reposted repeatedly', weight: 25, severity: 'high', source: 'heuristic' },
  high_applicant_count: { code: 'high_applicant_count', label: 'Unusually high applicant count', weight: 10, severity: 'low', source: 'heuristic' },
  no_salary_disclosed: { code: 'no_salary_disclosed', label: 'No salary disclosed', weight: 8, severity: 'low', source: 'heuristic' },
  vague_description: { code: 'vague_description', label: 'Vague, boilerplate description', weight: 15, severity: 'medium', source: 'text' },
  evergreen_language: { code: 'evergreen_language', label: 'Evergreen "always hiring" language', weight: 20, severity: 'high', source: 'text' },
  data_harvest_signals: { code: 'data_harvest_signals', label: 'Possible data-harvesting signals', weight: 22, severity: 'high', source: 'text' },
  mismatched_company: { code: 'mismatched_company', label: 'Title/company/domain mismatch', weight: 12, severity: 'medium', source: 'heuristic' },
  /**
   * Spec 33 — the only rule fed by other users' history rather than this
   * posting. Registry default is the >=0.5 unanswered-rate tier (weight 12,
   * medium); the >=0.7 tier overrides to weight 20/high via `reasonFromCode`.
   * 20 is deliberately below `expired_posting`/`reposted_frequently` (25 each)
   * so this rule alone can never push a job into `high_risk` (score >= 60).
   */
  employer_rarely_replies: {
    code: 'employer_rarely_replies',
    label: 'Most applicants report no reply from this employer',
    weight: 12,
    severity: 'medium',
    source: 'heuristic',
  },
};

/** Clamp a raw score into the valid 0–100 integer range. */
export function clampScore(n: number): number {
  if (Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

/** Sum reason weights into a final ghost score (Spec 02 §5.1). */
export function computeGhostScore(reasons: Pick<GhostReason, 'weight'>[]): number {
  return clampScore(reasons.reduce((sum, r) => sum + r.weight, 0));
}

/** Build a `GhostReason` from a rule code, using registry defaults. */
export function reasonFromCode(
  code: GhostRuleCode,
  overrides: Partial<Pick<GhostReason, 'label' | 'weight' | 'severity'>> = {},
): GhostReason {
  const rule = GHOST_RULES[code];
  return {
    code,
    label: overrides.label ?? rule.label,
    weight: overrides.weight ?? rule.weight,
    severity: overrides.severity ?? rule.severity,
  };
}

export interface GhostSummary {
  score: number;
  band: z.infer<typeof GhostBand>;
  reasons: GhostReason[];
}

/** Combine a set of reasons into the final score + band used by the API/UI. */
export function summarizeGhost(reasons: GhostReason[]): GhostSummary {
  const score = computeGhostScore(reasons);
  return { score, band: ghostBand(score), reasons };
}
