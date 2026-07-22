/**
 * Tier 2 adapter (Spec 02 §5.2, Spec 16) for nofluffjobs.com. Selectors verified
 * against live markup **2026-07-22** (Angular SSR, `ng-app-id="serverApp"`).
 *
 * NoFluffJobs ships a `JobPosting` JSON-LD block, so per Spec 16 §3 this adapter
 * exists for two specific gaps rather than for the whole draft:
 *
 * 1. **The stale-block veto (§3.1).** The block carries **no `url`**, so
 *    `describesOtherPosting` can never fire and the rendered title is the only
 *    guard against a node left behind by a client-side navigation. Reading
 *    title + company here is what arms it.
 * 2. **Salary.** `baseSalary` is always a single point figure on whatever period
 *    the board felt like — `150 / Hour`, `340000 / Year`, `30000 / Month` — while
 *    the page renders a real monthly range. The rendered range is the honest
 *    value; `preferRenderedRange` in `extract.ts` is what lets it win.
 * 3. **Description.** The JSON-LD `description` holds the "Opis oferty" section
 *    **and nothing else** — the requirements and the daily tasks, which are most
 *    of what the posting actually says, are rendered only in the DOM. Same shape
 *    as the salary gap: Tier 1 publishes a fragment and merging field-by-field
 *    keeps the fragment, so `preferRenderedDescription` in `extract.ts` is what
 *    lets the fuller rendered text win.
 *
 * Anchors used are custom element names, ids and QA hooks — never build output
 * (the utility classes are Tailwind JIT and every `_ngcontent-*` attribute
 * carries a build hash). The two bare classes below, `.salary` and `.type`, are
 * the component's own structural names inside `common-posting-salaries-list`,
 * not generated utilities:
 * - title      — `h1` inside `common-posting-header`
 * - company    — `a#postingCompanyUrl`
 * - salary     — the **first** `.salary` block of the first
 *                `common-posting-salaries-list`, deliberately excluding the
 *                `common-posting-original-salaries` popover (see below)
 * - contract   — the same `.salary` block's caption ("+ VAT (B2B)", "(UoP)")
 * - seniority  — `#posting-seniority`
 * - work mode  — `[common-posting-locations-provinces]` / `common-posting-locations`
 * - description— every `section[data-cy-section^="JobOffer_"]` and
 *                `section[id^="posting-"]` (see `postingDescription`)
 *
 * Signals (Spec 16 §4): NoFluffJobs publishes **no applicant count** anywhere,
 * and the posting page shows only "Oferta ważna do / Offer valid until", which
 * is `validThrough` — not a posted date. `datePosted` therefore comes from
 * JSON-LD alone, and `domScanner`'s generic phrases need no board-specific
 * anchor here.
 */

import type { ExtractedJobDraft } from '@/types/parse-job';
import {
  blockText,
  contractTypeFromText,
  firstText,
  parseSalaryText,
  seniorityFromText,
  workModeFromText,
} from '../dom';

/**
 * The salary list rendered in the apply box. A second, identical list lives
 * inside `common-posting-original-salaries` — a collapsed "Salary details"
 * popover restating the **same** posting in the employer's original unit
 * ("120 – 150 PLN per hour" for a job the page headlines at
 * "20 160 – 25 200 PLN per month"). Reading both would mix two scales of the
 * same figure, so this selects the list that is not inside that popover.
 *
 * Spec 16 §6.1's other shape — one list holding a B2B block *and* a UoP block —
 * was not observed: all nine sampled postings with a salary list rendered
 * exactly one block, because NoFluffJobs headlines a single contract type per
 * posting. The first-block rule below is therefore a guarantee rather than a
 * transcription of live markup, and is tested as one.
 */
const SALARY_LIST = 'common-posting-salaries-list';
const ORIGINAL_SALARIES = 'common-posting-original-salaries';

function primarySalaryBlock(doc: Document): Element | null {
  for (const list of Array.from(doc.querySelectorAll(SALARY_LIST))) {
    if (list.closest(ORIGINAL_SALARIES)) continue;
    // Several ranges = several contract types (B2B and UoP). Spec 16 §6.1: take
    // the block the board itself put first and read the contract type from that
    // same block — never a min from one and a max from the other.
    const block = list.querySelector('.salary');
    if (block) return block;
  }
  return null;
}

/**
 * Everything the posting renders as its own content, in document order, with the
 * `<h2>` headings kept so each block says what it is.
 *
 * A posting is not one description block. NoFluffJobs splits it across
 * "Opis wymagań" (`JobOffer_Requirements`), "Opis oferty" (`#posting-description`),
 * "Zakres obowiązków" (`#posting-tasks`), "Szczegóły oferty" (`#posting-specs`)
 * and several more, and the set varies per posting — of ten sampled postings, one
 * had no "Opis oferty" section at all. So the rule is the board's own markup
 * contract rather than a list of the sections we find interesting: every
 * `section` the board marks as posting content goes in. Choosing which sections
 * deserve to be captured would be us editing what the employer published, and
 * Spec 11 presents extracted fields as a record of what *was* published.
 *
 * Two shapes this has to survive, both observed live:
 * - **Nesting.** On some postings `JobOffer_Requirements` wraps sub-`section`s of
 *   its own. Taking every match would then emit that text twice, so a section
 *   contained by another match is skipped — the outermost one already covers it.
 * - **Content outside `nfj-read-more`.** "Opis oferty" and "Opis wymagań" wrap
 *   their body in that expander; "Zakres obowiązków" renders a bare `<ol>`
 *   directly in the section. Anchoring on the expander would silently drop it.
 *
 * `common-posting-translate-section` ("Original text. / Show translation") and
 * the off-screen `popover-content` tooltips are UI chrome, not the posting, and
 * are removed — from a **clone**, since `doc` here is the live page.
 */
const POSTING_SECTIONS = 'section[data-cy-section^="JobOffer_"], section[id^="posting-"]';
const DESCRIPTION_CHROME = 'common-posting-translate-section, popover-content';

function postingDescription(doc: Document): string | null {
  const sections = Array.from(doc.querySelectorAll(POSTING_SECTIONS));
  const blocks: string[] = [];

  for (const section of sections) {
    if (sections.some((other) => other !== section && other.contains(section))) continue;

    const clone = section.cloneNode(true) as Element;
    for (const chrome of Array.from(clone.querySelectorAll(DESCRIPTION_CHROME))) chrome.remove();

    const text = blockText(clone);
    if (text) blocks.push(text);
  }

  return blocks.length ? blocks.join('\n\n') : null;
}

export function noFluffJobsAdapter(doc: Document): Partial<ExtractedJobDraft> {
  const draft: Partial<ExtractedJobDraft> = {};

  const title = firstText(doc, ['common-posting-header h1', 'h1']);
  if (title) draft.title = title;

  const company = firstText(doc, ['a#postingCompanyUrl', '[data-cy="JobOffer_CompanyProfile"]']);
  if (company) draft.company = company;

  const salaryBlock = primarySalaryBlock(doc);
  if (salaryBlock) {
    const salary = parseSalaryText(salaryBlock.querySelector('h4')?.textContent);
    if (salary.salary_min !== null) draft.salary_min = salary.salary_min;
    if (salary.salary_max !== null) draft.salary_max = salary.salary_max;
    if (salary.currency !== null) draft.currency = salary.currency;

    const contractType = contractTypeFromText(salaryBlock.querySelector('.type')?.textContent);
    if (contractType) draft.contract_type = contractType;
  }

  const seniority = seniorityFromText(firstText(doc, ['#posting-seniority']));
  if (seniority) draft.seniority = seniority;

  // A bare city list ("Warszawa, Kraków") maps to null rather than on_site —
  // an office address is not a statement about how the role is worked.
  const workMode = workModeFromText(
    firstText(doc, ['[common-posting-locations-provinces]', 'common-posting-locations']),
  );
  if (workMode) draft.work_mode = workMode;

  const description = postingDescription(doc);
  if (description) draft.description = description;

  return draft;
}
