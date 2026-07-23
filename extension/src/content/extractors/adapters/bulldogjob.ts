/**
 * Tier 2 adapter (Spec 02 §5.2, Spec 16) for Bulldogjob. Markup verified against
 * live postings **2026-07-22** (Next.js Pages Router, server-rendered).
 *
 * **One board, two domains.** A posting is served at
 * `https://bulldogjob.pl/companies/jobs/<id>-<slug>` and, in English, at the same
 * path on `bulldogjob.com` — the two are declared as each other's `hreflang`
 * alternates, and the JSON-LD `@id` always names the `.com` one whichever host
 * you are on. Both hosts are registered here and in `manifest.config.ts`.
 *
 * **Unlike theprotocol.it, Tier 1 works here**: every sampled posting carries a
 * real `JobPosting` block with a monthly PLN range, `datePosted`, `validThrough`
 * and a description that concatenates *all* of the page's sections (so §6.4's
 * `preferRenderedDescription` has nothing to correct — checked on 7 of 7). This
 * adapter therefore exists for the two things JSON-LD gets wrong or omits: the
 * salary (see below) and the employment facts, plus the §3.1 stale-block veto,
 * which needs a rendered title from *somewhere*.
 *
 * **What the DOM can be anchored on: almost nothing.** The board ships no
 * `data-test`/`data-testid` vocabulary at all, and every class on the page is
 * either a Tailwind utility (`mb-4`, `text-c22`) or build-hashed styled-jsx
 * (`jsx-4039385543`) — exactly what Spec 16 forbids selecting on. Two semantic
 * anchors survive, and they are all this reads out of the DOM:
 * - title   — the page's single `h1`
 * - company — the first `a[href*="/companies/profiles/"]` that has text (the
 *             logo link above it points at the same profile and is empty)
 *
 * **Everything else comes from `#__NEXT_DATA__`** — a complete structured record
 * of the posting (`employmentSalary`, `b2bSalary`, `experienceLevel`,
 * `workModes`, `publishedAt`, `endsAt`, and the description sections). Per Spec
 * 16 §3.2 that payload is the SSR state of the page that was *first* loaded and
 * Next.js does not refresh it on a client-side route change, so it is read only
 * when its `job.id` appears in the page URL — which on this board it does
 * verbatim, the id being the URL's own `<id>-<slug>` segment.
 *
 * **Signals (Spec 16 §4): this board publishes none.** No posted-date phrase
 * ("2 tyg. temu"), no applicant count, no repost marker anywhere in the rendered
 * text — `domScanner` will find nothing here and that is not a gap to
 * re-investigate later. Staleness is scored from real dates instead: JSON-LD's
 * `datePosted`/`validThrough`, and this adapter's `publishedAt`/`endsAt` when
 * Tier 1 is absent.
 */

import type { ExtractedJobDraft } from '@/types/parse-job';
import type { ContractType, Seniority } from '@/types/job';
import { blockText, firstText, parseSalaryText, workModeFromText } from '../dom';

/**
 * The board's posting-URL grammar, enforced here because the manifest cannot
 * express it: `matches` patterns have one wildcard form, so the narrowest
 * pattern that claims every posting (`/companies/jobs/*`) also claims the
 * board's filtered listings at `/companies/jobs/s/city,Warszawa`. A listing
 * renders an `h1` of its own ("Oferty pracy IT"), and an adapter that read it
 * would hand a real-looking title to a page that is not a posting.
 *
 * Postings are always `<numeric id>-<slug>`; listings never are.
 */
const POSTING_PATH = /\/companies\/jobs\/\d+-/;

/** The company-profile link the board renders next to the posting header. */
const COMPANY_LINK = 'a[href*="/companies/profiles/"]';

/**
 * `experienceLevel` is a controlled vocabulary, not prose — the board's own five
 * values, read off its listing filters — so it is mapped exactly rather than
 * pattern-matched. `seniorityFromText` would not fire on "medium" anyway
 * (`\bmid\b` does not match inside it), and guessing is worse than a gap.
 */
const SENIORITY_BY_LEVEL: Record<string, Seniority> = {
  intern: 'intern',
  junior: 'junior',
  medium: 'mid',
  senior: 'senior',
  lead: 'lead',
};

interface PayloadSalary {
  money?: unknown;
  currency?: unknown;
  timeframe?: unknown;
  hidden?: unknown;
}

interface PayloadJob {
  id?: unknown;
  publishedAt?: unknown;
  endsAt?: unknown;
  experienceLevel?: unknown;
  workModes?: unknown;
  showSalary?: unknown;
  b2bSalary?: PayloadSalary | null;
  employmentSalary?: PayloadSalary | null;
  otherSalary?: PayloadSalary | null;
  details?: unknown;
  requirements?: unknown;
  offer?: unknown;
}

/**
 * The posting record embedded in `#__NEXT_DATA__`, but only when it describes the
 * posting currently open. See the module header: after a client-side navigation
 * this payload still describes the page the tab loaded first, so the id it
 * carries has to appear in the URL we were handed. An exact identity check, not
 * a heuristic.
 */
function payloadFor(doc: Document, url: string): PayloadJob | null {
  const node = doc.querySelector('script#__NEXT_DATA__');
  if (!node?.textContent) return null;

  let job: PayloadJob | undefined;
  try {
    job = JSON.parse(node.textContent)?.props?.pageProps?.data?.job;
  } catch {
    return null;
  }

  const id = typeof job?.id === 'string' ? job.id : null;
  return id && url.includes(id) ? (job as PayloadJob) : null;
}

/**
 * The contract blocks in the order the page renders them, with the contract type
 * each one *is*. `contractOther` is the board's own catch-all: its salary is as
 * real as the others, but there is no honest `ContractType` for it, so the type
 * stays a gap while the figures still get read.
 */
function contractBlocks(job: PayloadJob): Array<[PayloadSalary | null | undefined, ContractType | null]> {
  return [
    [job.b2bSalary, 'contract'],
    [job.employmentSalary, 'full_time'],
    [job.otherSalary, null],
  ];
}

/**
 * The first contract block the page renders **that this schema can represent**.
 *
 * Spec 16 §6.1 says to take the block the board presents first and never to mix
 * two, and that is still the rule — this only skips blocks that are not
 * candidates at all. `ExtractedJobDraft` has no period field, so an hourly rate
 * written into `salary_min` renders a number the posting never showed; a B2B
 * block quoted per hour is therefore not "the first choice" but "not
 * expressible", and passing over it leaves exactly one candidate rather than a
 * choice between two. Skipping it matters: on the sampled posting that renders
 * both, the alternative was letting the board's own blended `baseSalary` stand
 * (see the change log), which is the very defect §6.1 exists to prevent.
 */
function representableSalary(
  job: PayloadJob,
): { parts: ReturnType<typeof parseSalaryText>; contract: ContractType | null } | null {
  if (job.showSalary === false) return null;

  for (const [salary, contract] of contractBlocks(job)) {
    if (!salary || salary.hidden === true) continue;
    if (typeof salary.money !== 'string' || salary.timeframe !== 'month') continue;

    const currency = typeof salary.currency === 'string' ? salary.currency : '';
    const parts = parseSalaryText(`${salary.money} ${currency}`);
    if (parts.salary_min === null) continue;
    return { parts, contract };
  }
  return null;
}

/**
 * The posting's own sections, in the order the page renders them. They are HTML
 * strings in the payload, so they are parsed in a **detached** document — an
 * inert one that never touches the live page and fetches nothing.
 */
function postingDescription(doc: Document, job: PayloadJob): string | null {
  const html = [job.details, job.requirements, job.offer].filter(
    (part): part is string => typeof part === 'string' && part.trim() !== '',
  );
  if (html.length === 0) return null;

  const inert = doc.implementation.createHTMLDocument('');
  inert.body.innerHTML = html.join('\n');
  return blockText(inert.body);
}

/** An ISO instant, or null for anything the payload did not state as one. */
function isoOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}

export function bulldogjobAdapter(doc: Document, url: string): Partial<ExtractedJobDraft> {
  const draft: Partial<ExtractedJobDraft> = {};
  if (!POSTING_PATH.test(url)) return draft;

  const title = firstText(doc, ['h1']);
  if (title) draft.title = title;

  // The logo link above the name points at the same profile and has no text;
  // `firstText` walks selectors, not siblings, so the elements are filtered here.
  const company = [...doc.querySelectorAll(COMPANY_LINK)]
    .map((el) => el.textContent?.trim())
    .find((text) => text);
  if (company) draft.company = company;

  const job = payloadFor(doc, url);
  if (!job) return draft;

  const salary = representableSalary(job);
  if (salary) {
    const { salary_min, salary_max, currency } = salary.parts;
    if (salary_min !== null) draft.salary_min = salary_min;
    if (salary_max !== null) draft.salary_max = salary_max;
    if (currency) draft.currency = currency;
    // Spec 16 §6.1 — the type comes from the same block as the figures, or not
    // at all.
    if (salary.contract) draft.contract_type = salary.contract;
  }

  const seniority =
    typeof job.experienceLevel === 'string' ? SENIORITY_BY_LEVEL[job.experienceLevel] : undefined;
  if (seniority) draft.seniority = seniority;

  // `workModes` is a list because a posting may accept several ("full-remote"
  // *and* "on-site", observed). `work_mode` holds one value, so recording a
  // choice the employer did not make would narrow the posting — omit instead
  // (the same rule theprotocol.it's multi-value facts rows get).
  const modes = Array.isArray(job.workModes) ? job.workModes : [];
  const workMode = modes.length === 1 ? workModeFromText(String(modes[0])) : null;
  if (workMode) draft.work_mode = workMode;

  const description = postingDescription(doc, job);
  if (description) draft.description = description;

  const postedAt = isoOrNull(job.publishedAt);
  if (postedAt) draft.postedAt = postedAt;

  const validThrough = isoOrNull(job.endsAt);
  if (validThrough) draft.validThrough = validThrough;

  return draft;
}
