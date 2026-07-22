/**
 * Tier 2 adapter (Spec 02 §5.2, Spec 16) for theprotocol.it. Selectors verified
 * against live markup **2026-07-22** (Next.js Pages Router, server-rendered).
 *
 * Unlike every other board in the registry, theprotocol.it publishes **no
 * `JobPosting` JSON-LD at all** — the only `application/ld+json` on a posting is
 * a `BreadcrumbList`. Tier 1 therefore produces nothing and this adapter is the
 * whole draft, not a patch over specific gaps (Spec 16 §3). A consequence worth
 * naming: §3.1's stale-block veto has nothing to veto here, so the guard that
 * matters instead is the payload check described below.
 *
 * The board renders every field into the DOM behind a stable `data-test` QA
 * vocabulary, which is what this reads:
 * - title      — `[data-test="text-offerTitle"]`
 * - company    — `[data-test="text-employer-applySection"]`, which is the bare
 *                name; `text-offerEmployer` carries a "Firma: " / "Company: "
 *                prefix and is only a fallback
 * - salary     — the **first** `[data-test="section-contract"]` (see below)
 * - contract   — that same block's `text-contractName`
 * - seniority  — `[data-test="content-positionLevels"]`
 * - work mode  — `[data-test="content-workModes"]`
 * - description— every section wrapper the board marks with an UPPER_SNAKE
 *                `data-test` (see `postingDescription`), per Spec 16 §6.4
 *
 * Nothing is anchored on class names: they are build-hashed CSS-module output
 * (`class="s155pz0p"`), which is exactly what Spec 16 forbids.
 *
 * **Signals (Spec 16 §4) — and the one thing the DOM cannot give.** The page
 * prints dates as prose ("od: 22 lipca 2026", "from: 22 July 2026"), but the
 * server payload in `#__NEXT_DATA__` carries them as ISO instants. Reading them
 * makes this the first adapter in the repo to supply `postedAt` from Tier 2,
 * which feeds the Ghostbuster age heuristic directly instead of leaving it to
 * `domScanner`'s phrase matching.
 *
 * That payload is **not safe to read unguarded**. It is the SSR state of the
 * page that was *first loaded*, and Next.js does not refresh it on a client-side
 * route change — browse from one offer to another and it still describes the
 * first. This is precisely the stale-node problem Spec 16 §3.1 describes for
 * JSON-LD, so it gets the same treatment, sharpened: the payload is used only
 * when its `offer.id` appears in the page URL, which on this board contains the
 * id verbatim (`…,oferta,01000000-51e5-…`). An exact identity check, not a
 * heuristic — and the reason this adapter needs the `url` argument.
 *
 * That grammar holds across **both** of the board's posting URL shapes — the
 * `/szczegoly/praca/<slug>,oferta,<id>` its own listings link to, and the shorter
 * `/praca/<slug>,oferta,<id>` that shared links use (a distinct route, served by
 * the Next root entry rather than `/szczegoly/praca/[[...slug]]`, with identical
 * markup and payload). Both are matched in `manifest.config.ts`.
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

const test = (name: string): string => `[data-test="${name}"]`;

/**
 * A posting-content section wrapper. The board tags them with an UPPER_SNAKE
 * key carried on **both** `data-test` and `id` (`REQUIREMENTS`, `PROJECT`,
 * `WORKSTYLE`, `PROGRESS_AND_BENEFITS`, `RECRUITMENT`, `ABOUT_US` — verified on
 * 6 of 6 sampled postings), while every other hook on the page is camelCase or
 * kebab-case. The case *is* the board's own contract for "this is the posting",
 * so matching on it rather than on a hand-written list is what keeps a section
 * the board adds later from being silently dropped (Spec 16 §6.4).
 */
const SECTION_ID = /^[A-Z][A-Z_]*$/;
const SECTION_WRAPPER = '[data-test][id]';

/**
 * theprotocol.it renders its own **AI-generated summary** of the posting into
 * `[data-test="text-summaryAiContent"]`, labelled "Podsumowanie wygenerowane
 * przez AI". It sits outside the section wrappers above, so it is excluded by
 * construction rather than by a filter — but it is named here because capturing
 * it would be wrong twice over: the product is deterministic by design (no LLM
 * anywhere in the pipeline, Spec 02), and the detail dialog presents extracted
 * fields as a record of what the *employer* published (Spec 11), not of what
 * another vendor's model said about it.
 */
function postingDescription(doc: Document): string | null {
  const sections = [...doc.querySelectorAll(SECTION_WRAPPER)].filter((el) => SECTION_ID.test(el.id));

  const blocks: string[] = [];
  for (const section of sections) {
    if (sections.some((other) => other !== section && other.contains(section))) continue;

    const text = blockText(section);
    if (text) blocks.push(text);
  }

  return blocks.length ? blocks.join('\n\n') : null;
}

/**
 * The salary block the page presents first. `offer-salary-item` is the *widget*
 * — it wraps one `section-contract` per contract type the employer offers, and
 * marks itself `data-is-single="false"` when there is more than one (observed on
 * 3 of 6 sampled postings: "umowa o pracę" + "umowa zlecenie", "B2B contract" +
 * "contract of employment"). Spec 16 §6.1 forbids blending them, so figures,
 * period and contract name are all read from this one block or not at all —
 * anchoring on the widget instead would let a later `querySelector` fall through
 * to the second contract's name once the first block omits one.
 */
function primaryContract(doc: Document): Element | null {
  return doc.querySelector(test('section-contract'));
}

/**
 * The board states the salary's period separately ("/ mies.", "/ mth."), and we
 * only accept a monthly one. `ExtractedJobDraft` has no period field, so storing
 * an hourly or annual figure in `salary_min` renders a number the posting never
 * showed — the exact defect Spec 16 §6.1's amendment was written about after
 * NoFluffJobs published `340000 / Year` for a 20 000 – 28 333 / month job. Here
 * the period is legible, so the honest response to a non-monthly figure is to
 * omit the salary rather than to reinterpret it.
 */
const MONTHLY = /(mies|mth|month|miesi[ęe]czn)/i;

/**
 * A facts row that lists more than one value — "hybrydowa • stacjonarna",
 * "remote • hybrid • full office" — is the board saying the employer will accept
 * any of them. `work_mode` and `seniority` hold exactly one value each, so there
 * is no way to record that without narrowing the posting to a claim it did not
 * make; per Spec 16 §2 the field is omitted instead.
 */
function singleValue(text: string | null): string | null {
  return text && !text.includes('•') ? text : null;
}

/**
 * The offer id embedded in the page URL (`…,oferta,<id>`), used to prove the
 * `#__NEXT_DATA__` payload describes the posting currently open. See the module
 * header: that payload survives a client-side navigation unchanged.
 */
function payloadFor(doc: Document, url: string): { publicationDetails?: Record<string, unknown> } | null {
  const node = doc.querySelector('script#__NEXT_DATA__');
  if (!node?.textContent) return null;

  let offer: { id?: unknown; publicationDetails?: Record<string, unknown> };
  try {
    offer = JSON.parse(node.textContent)?.props?.pageProps?.offer;
  } catch {
    return null;
  }

  const id = typeof offer?.id === 'string' ? offer.id : null;
  return id && url.includes(id) ? offer : null;
}

/** An ISO instant, or null for anything the payload did not state as one. */
function isoOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}

export function theProtocolAdapter(doc: Document, url: string): Partial<ExtractedJobDraft> {
  const draft: Partial<ExtractedJobDraft> = {};

  const title = firstText(doc, [test('text-offerTitle')]);
  if (title) draft.title = title;

  const company = firstText(doc, [test('text-employer-applySection'), test('text-offerEmployer')]);
  // The fallback hook prefixes the name with the row's own label.
  if (company) draft.company = company.replace(/^(firma|company)\s*:\s*/i, '');

  const contract = primaryContract(doc);
  if (contract) {
    const period = contract.querySelector(test('text-contractTimeUnits'))?.textContent;
    const figures = contract.querySelector(test('text-contractSalary'))?.textContent;

    if (figures && MONTHLY.test(period ?? '')) {
      const { salary_min, salary_max, currency } = parseSalaryText(figures);
      if (salary_min !== null) draft.salary_min = salary_min;
      if (salary_max !== null) draft.salary_max = salary_max;
      // The board writes the currency as "zł"; `parseSalaryText` maps it to PLN.
      if (currency) draft.currency = currency;
    }

    const contractType = contractTypeFromText(
      contract.querySelector(test('text-contractName'))?.textContent,
    );
    if (contractType) draft.contract_type = contractType;
  }

  const seniority = seniorityFromText(singleValue(firstText(doc, [test('content-positionLevels')])));
  if (seniority) draft.seniority = seniority;

  const workMode = workModeFromText(singleValue(firstText(doc, [test('content-workModes')])));
  if (workMode) draft.work_mode = workMode;

  const description = postingDescription(doc);
  if (description) draft.description = description;

  const published = payloadFor(doc, url)?.publicationDetails;
  if (published) {
    const postedAt = isoOrNull(published.dateOfInitialPublicationUtc);
    if (postedAt) draft.postedAt = postedAt;

    const validThrough = isoOrNull(published.archivizationDateUtc);
    if (validThrough) draft.validThrough = validThrough;
  }

  return draft;
}
