/**
 * Tier 2 adapter (Spec 02 §5.2) for justjoin.it. Not just a JSON-LD fallback:
 * justjoin.it's JobPosting block carries **no `url`**, so on SPA navigation the
 * stale-block guard depends on this adapter reading a complete posting (title +
 * company) from the rendered DOM. Selectors verified against live markup
 * 2026-07-21; live classes are build-hashed MUI, so anchors are semantic
 * (h1, the `?companies=` filter link, section-heading text).
 */

import type { ExtractedJobDraft } from '@/types/parse-job';
import { firstBlockText, firstText, parseSalaryText, sectionAfterHeading } from '../dom';

/** "Job description" / "Opis oferty|stanowiska|pracy" section heading. */
const DESCRIPTION_HEADING = /^\s*(job description|opis(\s+(oferty|stanowiska|pracy))?)\s*$/i;

export function justJoinItAdapter(doc: Document): Partial<ExtractedJobDraft> {
  const draft: Partial<ExtractedJobDraft> = {};

  const title = firstText(doc, ['[data-testid="job-title"]', 'h1']);
  if (title) draft.title = title;

  // Live top card: <a href="/job-offers/all-locations?companies=X"><h2>X</h2></a>
  const company = firstText(doc, [
    'a[href*="companies="] h2',
    '[data-testid="company-name"]',
    'h2[class*="company" i]',
    'a[href*="/company/"]',
  ]);
  if (company) draft.company = company;

  const description =
    firstBlockText(doc, ['[data-testid="job-description"]', 'div[class*="description" i]']) ??
    sectionAfterHeading(doc, DESCRIPTION_HEADING);
  if (description) draft.description = description;

  const salaryText = firstText(doc, ['[data-testid="salary"]', '[class*="salary" i]']);
  const salary = parseSalaryText(salaryText);
  if (salary.salary_min !== null) draft.salary_min = salary.salary_min;
  if (salary.salary_max !== null) draft.salary_max = salary.salary_max;
  if (salary.currency !== null) draft.currency = salary.currency;

  return draft;
}
