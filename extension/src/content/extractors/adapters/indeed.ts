/**
 * Tier 2 adapter (Spec 02 §5.2, Spec 16) for Indeed. Selectors verified against
 * live postings on `pl.indeed.com` **2026-07-23**.
 *
 * **Read the sample size before trusting this.** Indeed serves a bot check after
 * a couple of automated page loads — even paced at 105 s — so verification here
 * is **three postings with full markup** plus fifteen listing cards, not the
 * eight-plus every other board in Spec 16 got. Nothing below is inferred from a
 * board that "usually" does something: it is what those three pages contained,
 * and the fields the samples did not settle are left as gaps rather than
 * guessed. §9's re-verification note matters more here than anywhere else.
 *
 * **The route.** Only `.../viewjob?jk=<id>` is claimed, in the manifest and again
 * here. Indeed's other posting surface — the side pane at `/jobs?vjk=<id>`, which
 * swaps postings client-side — is deliberately **out of scope**: it could not be
 * sampled, and it is the exact shape §3.1 warns about, since Indeed's JSON-LD
 * carries **no `url`** and the rendered title is therefore the only guard against
 * a block left behind by the previous posting. Capturing the wrong job silently
 * is worse than not capturing.
 *
 * **What Tier 1 gets right here:** title, company, description, and (§6.2) the
 * dates, for whatever an aggregator's dates are worth — see the change log for
 * why `validThrough` looks generated at render time. **What it gets wrong:** the
 * period on `baseSalary` and a multi-valued `employmentType`; both were fixed in
 * `jsonLd.ts` rather than here, because neither defect is Indeed's alone.
 *
 * Anchors (every one of them unique on all three sampled pages; the `css-*`
 * classes on this board are emotion hashes and are never selected on):
 * - title       — `h1[data-testid="jobsearch-JobInfoHeader-title"]`
 * - company     — `[data-testid="inlineHeader-companyName"]` (a link on 2/3
 *                 samples, a bare span on the third — the text is read either way)
 * - work mode   — `[data-testid="inlineHeader-companyLocation"]`, which held a
 *                 plain city on both samples that had it. See `workMode` below.
 * - salary +
 *   contract    — `#salaryInfoAndJobType`
 * - description — `#jobDescriptionText`
 *
 * **Signals (Spec 16 §4): none in the rendered text** — no posted-date phrase, no
 * applicant count, no repost marker. Indeed does hold both facts in its embedded
 * state payload (`"age":"30+ dni temu"`, `"applicants":null`), but that payload is
 * neither rendered nor addressable the way §3.2's `#__NEXT_DATA__` is, and "30+
 * dni" is coarser than the `datePosted` Tier 1 already reads.
 */

import type { ExtractedJobDraft } from '@/types/parse-job';
import type { ContractType } from '@/types/job';
import { blockText, contractTypeFromText, firstText, parseSalaryText, workModeFromText } from '../dom';

const TITLE = 'h1[data-testid="jobsearch-JobInfoHeader-title"]';
const COMPANY = '[data-testid="inlineHeader-companyName"]';
const LOCATION = '[data-testid="inlineHeader-companyLocation"]';
const SALARY_AND_TYPE = '#salaryInfoAndJobType';
const DESCRIPTION = '#jobDescriptionText';

/**
 * The posting route, re-checked here because the registry dispatches on hostname
 * alone: every other Indeed page (search, company profile, the `/jobs?vjk=` side
 * pane) renders a heading of its own, and an adapter that read it would hand a
 * real-looking title to a page that is not the posting we were asked to capture.
 */
function isPostingUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return /\/viewjob$/.test(u.pathname.replace(/\/+$/, '')) && u.searchParams.get('jk') !== null;
  } catch {
    return false;
  }
}

/**
 * The pay period Indeed prints after every figure in this widget ("7 500-12 000
 * PLN **za miesiąc**"). `ExtractedJobDraft` has no period column — every figure
 * it holds is read as a monthly one — so anything but a month would put a number
 * on the card that the posting never showed.
 *
 * All three sampled postings quoted a month, in the widget and in the JSON-LD
 * (`unitText: "MONTH"`) alike. The guard is here because the board states the
 * period *at all*: a widget that prints "za miesiąc" prints something else when
 * the pay is not monthly, and Indeed is an aggregator republishing whatever the
 * source ad quoted. Monthly is therefore required, not merely "not obviously
 * yearly" — an unrecognised period is an unknown one, and the figure is dropped.
 */
const MONTHLY = /(za\s+miesi[ąa]c|miesi[ęe]cznie|per\s+month|a\s+month|\/\s*mies)/i;

/** "Od 5 400 PLN za miesiąc" states a floor only; "Do 900 PLN" states a ceiling only. */
const FROM_ONLY = /^\s*(od|from)\b/i;
const UP_TO_ONLY = /^\s*(do|up\s+to)\b/i;

/** A part that carries a currency and a digit is the salary; the rest is contract types. */
const LOOKS_LIKE_SALARY = /\d/;
const CURRENCY = /(PLN|EUR|USD|GBP|zł|€|\$|£)/i;

/**
 * One container, two facts. Its name says it holds both, and each sampled posting
 * rendered one span: either the salary ("7 500-12 000 PLN za miesiąc") or the
 * comma-separated contract types ("Umowa o pracę stałą, Umowa zlecenie, Kontrakt
 * B2B"). A posting that states both — which is what the id promises — puts them in
 * a span each, so every child is classified on its **own** text: reading the
 * container's would run the two together and hand the salary parser a string
 * ending in a contract type.
 */
function salaryAndTypeParts(doc: Document): string[] {
  const container = doc.querySelector(SALARY_AND_TYPE);
  if (!container) return [];
  const children = Array.from(container.children)
    .map((el) => el.textContent ?? '')
    .filter((text) => text.trim() !== '');
  const parts = children.length > 0 ? children : [container.textContent ?? ''];
  // Non-breaking spaces are how this board separates thousands ("7 500"); they
  // survive `parseSalaryText`, but the period and prefix patterns above read
  // better against ordinary spaces.
  return parts.map((text) => text.replace(/\u00A0/g, ' ').trim()).filter(Boolean);
}

interface RenderedSalary {
  salary_min?: number;
  salary_max?: number;
  currency?: string;
}

/** The monthly figure the widget shows, or nothing at all. */
function salaryFrom(part: string): RenderedSalary | null {
  if (!MONTHLY.test(part)) return null;

  const { salary_min, salary_max, currency } = parseSalaryText(part);
  if (salary_min === null) return null;

  const draft: RenderedSalary = {};
  if (!UP_TO_ONLY.test(part)) draft.salary_min = salary_min;
  if (!FROM_ONLY.test(part) && salary_max !== null) draft.salary_max = salary_max;
  if (currency) draft.currency = currency;
  return draft;
}

/**
 * The one contract type the posting offers, or null when it offers several.
 *
 * "Umowa o pracę stałą, Umowa zlecenie, Kontrakt B2B" is one posting open to
 * three arrangements (observed): `contract_type` holds one value, so recording
 * the first would put a decision on the card that the employer did not make.
 * Omit rather than narrow — the same rule theprotocol.it's multi-value rows get.
 */
function contractFrom(parts: string[]): ContractType | null {
  const types = new Set<ContractType>();
  for (const part of parts) {
    if (CURRENCY.test(part) && LOOKS_LIKE_SALARY.test(part)) continue;
    for (const label of part.split(/[,|·•]|\s[-–—]\s/)) {
      const type = contractTypeFromText(label);
      if (type) types.add(type);
    }
  }
  return types.size === 1 ? [...types][0] : null;
}

/**
 * Work mode off the header's location line.
 *
 * Honest about its evidence: both samples that render this line showed a plain
 * city ("Warszawa, mazowieckie"), and the one remote posting sampled omitted the
 * line entirely, so no remote or hybrid phrasing was observed here. It is read
 * anyway because `workModeFromText` is null-biased — a city name matches none of
 * its vocabulary — so the worst case is the gap this field would have been, while
 * a "Praca zdalna w …" line, if that is how the board writes it, is captured
 * instead of lost. Tier 1's `jobLocationType: TELECOMMUTE` already covers the
 * remote case whenever the JSON-LD block survives.
 */
function workMode(doc: Document): ReturnType<typeof workModeFromText> {
  return workModeFromText(firstText(doc, [LOCATION]));
}

export function indeedAdapter(doc: Document, url: string): Partial<ExtractedJobDraft> {
  const draft: Partial<ExtractedJobDraft> = {};
  if (!isPostingUrl(url)) return draft;

  const title = firstText(doc, [TITLE]);
  if (title) draft.title = title;

  const company = firstText(doc, [COMPANY]);
  if (company) draft.company = company;

  const parts = salaryAndTypeParts(doc);
  for (const part of parts) {
    const salary = salaryFrom(part);
    if (salary) {
      Object.assign(draft, salary);
      break;
    }
  }

  const contract = contractFrom(parts);
  if (contract) draft.contract_type = contract;

  const mode = workMode(doc);
  if (mode) draft.work_mode = mode;

  const description = blockText(doc.querySelector(DESCRIPTION));
  if (description) draft.description = description;

  return draft;
}
