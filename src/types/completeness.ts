import type { ExtractedJobDraft } from './parse-job';

/**
 * Deterministic field-coverage score (0..1) — replaces the old LLM "confidence".
 *
 * Pure and **zod-free** (type-only import), so the extension's injected content
 * script can compute it without bundling zod into the page. `title`/`company`
 * are always present (the draft requires them), so the floor is 2/8.
 */
export function jobCompleteness(draft: ExtractedJobDraft): number {
  const checks = [
    Boolean(draft.title.trim()),
    Boolean(draft.company.trim()),
    draft.salary_min !== null || draft.salary_max !== null,
    draft.currency !== null,
    draft.work_mode !== null,
    draft.contract_type !== null,
    Boolean(draft.description && draft.description.trim()),
    draft.postedAt !== null,
  ];
  const present = checks.filter(Boolean).length;
  return Math.round((present / checks.length) * 100) / 100;
}
