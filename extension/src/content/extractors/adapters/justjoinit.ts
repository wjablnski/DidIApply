/**
 * Tier 2 adapter (Spec 02 §5.2) for justjoin.it, used only when JSON-LD is
 * absent/incomplete. Selectors are best-effort and fixture-verified here; they
 * are the one site-coupled surface — validate against live markup as a follow-up.
 */

import type { ExtractedJobDraft } from '@/types/parse-job';
import { firstBlockText, firstText, parseSalaryText } from '../dom';

export function justJoinItAdapter(doc: Document): Partial<ExtractedJobDraft> {
  const draft: Partial<ExtractedJobDraft> = {};

  const title = firstText(doc, ['[data-testid="job-title"]', 'h1']);
  if (title) draft.title = title;

  const company = firstText(doc, [
    '[data-testid="company-name"]',
    'h2[class*="company" i]',
    'a[href*="/company/"]',
  ]);
  if (company) draft.company = company;

  const description = firstBlockText(doc, [
    '[data-testid="job-description"]',
    'div[class*="description" i]',
  ]);
  if (description) draft.description = description;

  const salaryText = firstText(doc, ['[data-testid="salary"]', '[class*="salary" i]']);
  const salary = parseSalaryText(salaryText);
  if (salary.salary_min !== null) draft.salary_min = salary.salary_min;
  if (salary.salary_max !== null) draft.salary_max = salary.salary_max;
  if (salary.currency !== null) draft.currency = salary.currency;

  return draft;
}
