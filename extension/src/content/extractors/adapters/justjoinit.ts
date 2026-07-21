/**
 * Tier 2 adapter (Spec 02 §5.2) for justjoin.it. Not just a JSON-LD fallback:
 * justjoin.it's JobPosting block carries **no `url`**, so on SPA navigation the
 * stale-block guard depends on this adapter reading a complete posting (title +
 * company) from the rendered DOM. Selectors verified against live markup
 * 2026-07-21; live classes are build-hashed MUI, so anchors are semantic
 * (h1, the `?companies=` filter link, section-heading text).
 */

import type { ExtractedJobDraft } from '@/types/parse-job';
import {
  contractTypeFromText,
  firstBlockText,
  firstChipText,
  firstText,
  parseSalaryText,
  sectionAfterHeading,
  seniorityFromText,
  workModeFromText,
} from '../dom';

/** "Job description" / "Opis oferty|stanowiska|pracy" section heading. */
const DESCRIPTION_HEADING = /^\s*(job description|opis(\s+(oferty|stanowiska|pracy))?)\s*$/i;

// The top-card employment facts are leaf MUI boxes with build-hashed classes;
// their exact text is the only stable anchor (see `firstChipText`). Full-string
// anchoring keeps "B2Bnetwork" (a company name) from matching the B2B chip.
const CONTRACT_CHIP = /^(b2b(\s+contract)?|kontrakt b2b|permanent|mandate(\s+contract)?|internship|umowa o prac[ęe])$/i;
const SENIORITY_CHIP = /^(intern|junior|mid|senior|c-level|expert)$/i;
const WORK_MODE_CHIP =
  /^(fully remote|remote|hybrid|office|in-office|on-?site|praca zdalna|hybrydowa|stacjonarna|\d+\s*onsite\s*\/\s*\d+\s*remote)$/i;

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

  const contractType = contractTypeFromText(firstChipText(doc, CONTRACT_CHIP));
  if (contractType) draft.contract_type = contractType;

  const seniority = seniorityFromText(firstChipText(doc, SENIORITY_CHIP));
  if (seniority) draft.seniority = seniority;

  const workMode = workModeFromText(firstChipText(doc, WORK_MODE_CHIP));
  if (workMode) draft.work_mode = workMode;

  return draft;
}
