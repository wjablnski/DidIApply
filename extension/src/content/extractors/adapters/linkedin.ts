/**
 * Tier 2 adapter (Spec 02 §5.2) for linkedin.com.
 *
 * LinkedIn's current UI ships **hashed, build-generated class names**
 * (`_53737314`, `a7d7b3de`, …), so class-based selectors are both unmatchable
 * today and guaranteed to rot on the next deploy. This adapter therefore anchors
 * on structure and semantics instead:
 *
 * - The posting's **title is a link to `/jobs/view/<id>`**, and on
 *   `/jobs/search-results/?currentJobId=<id>` that id is in the page URL — so we
 *   can resolve the posting the user actually has open rather than whichever card
 *   happens to come first in the results list.
 * - The **company is a link to `/company/…`**, looked up near the title so we
 *   don't pick up a different job's employer from the list.
 *
 * Legacy class selectors are kept as low-priority fallbacks for the older markup.
 */

import type { ExtractedJobDraft } from '@/types/parse-job';
import { firstBlockText, firstText, parseSalaryText } from '../dom';

/** How far up from the title we look for the company link before giving up. */
const COMPANY_SCOPE_DEPTH = 6;

function textOf(el: Element | null): string | null {
  const text = el?.textContent?.replace(/\s+/g, ' ').trim();
  return text ? text : null;
}

/** The posting id LinkedIn keeps in the URL while the details pane is open. */
export function currentJobId(url: string): string | null {
  try {
    return new URL(url).searchParams.get('currentJobId');
  } catch {
    return null;
  }
}

function findTitleElement(doc: Document, url: string): Element | null {
  const id = currentJobId(url);
  return (
    (id && doc.querySelector(`a[href*="/jobs/view/${id}"]`)) ||
    doc.querySelector('.job-details-jobs-unified-top-card__job-title') ||
    doc.querySelector('.top-card-layout__title') ||
    doc.querySelector('a[href*="/jobs/view/"]') ||
    doc.querySelector('h1')
  );
}

/**
 * The employer link closest to the title: walk up from the title and take the
 * first `/company/` link in each ancestor's subtree. Falls back to the first on
 * the page, which is right on a standalone `/jobs/view/…` page.
 */
function findCompany(doc: Document, titleEl: Element | null): string | null {
  let node = titleEl?.parentElement ?? null;
  for (let depth = 0; node && depth < COMPANY_SCOPE_DEPTH; depth += 1) {
    const company = textOf(node.querySelector('a[href*="/company/"]'));
    if (company) return company;
    node = node.parentElement;
  }
  return textOf(doc.querySelector('a[href*="/company/"]'));
}

export function linkedInAdapter(doc: Document, url: string): Partial<ExtractedJobDraft> {
  const draft: Partial<ExtractedJobDraft> = {};

  const titleEl = findTitleElement(doc, url);
  const title = textOf(titleEl);
  if (title) draft.title = title;

  const company = findCompany(doc, titleEl);
  if (company) draft.company = company;

  // `data-testid` is a maintained test hook, unlike the hashed class names — it
  // is the only stable anchor for the description block in the current UI.
  const description = firstBlockText(doc, [
    '[data-testid="expandable-text-box"]',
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
