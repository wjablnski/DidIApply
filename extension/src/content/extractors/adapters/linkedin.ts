/**
 * Tier 2 adapter (Spec 02 §5.2) for linkedin.com, used only when JSON-LD is
 * absent/incomplete — which is the common case on `/jobs/search/?currentJobId=…`,
 * where the page-level JSON-LD describes the search page rather than the posting
 * open in the side pane. The same top-card selectors cover both the standalone
 * `/jobs/view/…` page and that side pane, so switching jobs in the list keeps
 * resolving to the posting the user is actually looking at.
 *
 * Selectors are best-effort and fixture-verified here; validate against live
 * markup as a follow-up.
 */

import type { ExtractedJobDraft } from '@/types/parse-job';
import { firstText, parseSalaryText } from '../dom';

export function linkedInAdapter(doc: Document): Partial<ExtractedJobDraft> {
  const draft: Partial<ExtractedJobDraft> = {};

  const title = firstText(doc, [
    '.job-details-jobs-unified-top-card__job-title',
    '.jobs-unified-top-card__job-title',
    '.top-card-layout__title',
    'h1',
  ]);
  if (title) draft.title = title;

  const company = firstText(doc, [
    '.job-details-jobs-unified-top-card__company-name',
    '.jobs-unified-top-card__company-name',
    '.topcard__org-name-link',
    'a[href*="/company/"]',
  ]);
  if (company) draft.company = company;

  const description = firstText(doc, [
    '.jobs-description__content',
    '#job-details',
    '.description__text',
  ]);
  if (description) draft.description = description;

  const salaryText = firstText(doc, [
    '.jobs-details__salary-main-rail-card',
    '.compensation__salary',
    '[class*="salary" i]',
  ]);
  const salary = parseSalaryText(salaryText);
  if (salary.salary_min !== null) draft.salary_min = salary.salary_min;
  if (salary.salary_max !== null) draft.salary_max = salary.salary_max;
  if (salary.currency !== null) draft.currency = salary.currency;

  return draft;
}
