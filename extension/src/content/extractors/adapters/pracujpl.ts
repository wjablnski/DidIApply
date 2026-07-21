/**
 * Tier 2 adapter (Spec 02 §5.2) for pracuj.pl, used only when JSON-LD is
 * absent/incomplete. Selectors are best-effort and fixture-verified here; they
 * are the one site-coupled surface — validate against live markup as a follow-up.
 */

import type { ExtractedJobDraft } from '@/types/parse-job';
import { firstBlockText, firstText, parseSalaryText } from '../dom';

export function pracujPlAdapter(doc: Document): Partial<ExtractedJobDraft> {
  const draft: Partial<ExtractedJobDraft> = {};

  const title = firstText(doc, ['[data-test="text-positionName"]', 'h1']);
  if (title) draft.title = title;

  const company = firstText(doc, ['[data-test="text-employerName"]', 'h2[class*="employer" i]']);
  if (company) draft.company = company;

  const description = firstBlockText(doc, [
    '[data-test="section-description"]',
    '[data-test="section-offer-description"]',
    'div[class*="description" i]',
  ]);
  if (description) draft.description = description;

  // Prefer the bare amount element: the section wraps it together with
  // "net (+ VAT) / hr. | B2B contract", and stray tokens pollute parsing.
  const salaryText = firstText(doc, [
    '[data-test="text-earningAmount"]',
    '[data-test="section-salary"]',
    '[class*="salary" i]',
  ]);
  const salary = parseSalaryText(salaryText);
  if (salary.salary_min !== null) draft.salary_min = salary.salary_min;
  if (salary.salary_max !== null) draft.salary_max = salary.salary_max;
  if (salary.currency !== null) draft.currency = salary.currency;

  return draft;
}
