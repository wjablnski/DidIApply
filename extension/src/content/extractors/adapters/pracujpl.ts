/**
 * Tier 2 adapter (Spec 02 §5.2) for pracuj.pl — the only extraction source
 * there: live pracuj.pl offer pages ship **no JSON-LD** (verified 2026-07-21).
 * Anchored on the site's stable `data-test` hooks.
 */

import type { ExtractedJobDraft } from '@/types/parse-job';
import {
  blockText,
  contractTypeFromText,
  firstBlockText,
  firstText,
  parseSalaryText,
  seniorityFromText,
  workModeFromText,
} from '../dom';

/**
 * Live pracuj.pl has no single description container — the posting body is a
 * series of sections. Concatenated in page order; each section's own heading
 * ("Twoja odpowiedzialność", "Nasze wymagania", …) is part of its text, so the
 * saved description keeps its structure.
 */
const DESCRIPTION_SECTIONS = [
  '[data-test="section-about-project"]',
  '[data-test="section-responsibilities"]',
  '[data-test="section-requirements"]',
  '[data-test="section-technologies"]',
  '[data-test="section-offered"]',
  '[data-test="section-benefits"]',
  '[data-test="section-recruitment-stages"]',
];

export function pracujPlAdapter(doc: Document): Partial<ExtractedJobDraft> {
  const draft: Partial<ExtractedJobDraft> = {};

  const title = firstText(doc, ['[data-test="text-positionName"]', 'h1']);
  if (title) draft.title = title;

  const company = firstText(doc, ['[data-test="text-employerName"]', 'h2[class*="employer" i]']);
  if (company) draft.company = company;

  const sections = DESCRIPTION_SECTIONS.map((selector) =>
    blockText(doc.querySelector(selector)),
  ).filter((text): text is string => text !== null);
  const description =
    sections.length > 0
      ? sections.join('\n\n')
      : firstBlockText(doc, [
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

  // Employment facts live in the benefit list ("B2B contract", "full-time",
  // "home office work", "senior specialist (Senior)") and the salary line.
  const contractType = contractTypeFromText(
    firstText(doc, [
      '[data-test="text-contractTypeName"]',
      '[data-test="sections-benefit-contracts"]',
      '[data-test="sections-benefit-work-schedule"]',
    ]),
  );
  if (contractType) draft.contract_type = contractType;

  const seniority = seniorityFromText(
    firstText(doc, ['[data-test="sections-benefit-employment-type-name"]']),
  );
  if (seniority) draft.seniority = seniority;

  const workMode = workModeFromText(
    firstText(doc, ['[data-test="sections-benefit-work-modes-home-office"]']),
  );
  if (workMode) draft.work_mode = workMode;

  return draft;
}
