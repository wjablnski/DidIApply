/**
 * Tier 2 adapter (Spec 02 §5.2, Spec 16) for RocketJobs. Markup verified against
 * eight live postings **2026-07-23**.
 *
 * **Spec 16 §6 row 4 guessed this would be justjoin.it behind a second host
 * match — it is not.** The two boards are built by the same company and share a
 * skeleton (Next.js + MUI, build-hashed class names, an `h1` title and a
 * `?companies=` filter link for the employer), so the *anchors* transfer. The
 * **vocabulary does not**: RocketJobs is a non-IT board and prints its employment
 * facts as Polish prose — "Pełny etat", "Starszy specjalista / Senior", "Praca
 * hybrydowa" — where justjoin.it prints "B2B", "Senior", "Hybrid". Its
 * full-string chip patterns match none of them, so per §6 row 4 this is a
 * separate module reusing the shared `dom.ts` helpers, never a shared adapter
 * with per-host branches.
 *
 * **Tier 1 is good here and this adapter mostly backs it up.** All eight sampled
 * postings carry a real `JobPosting` with `datePosted`, `validThrough`, a
 * monthly PLN range wherever a salary is disclosed, and a description identical
 * to the rendered one (so §6.4's `preferRenderedDescription` has nothing to
 * correct — checked on 8 of 8, where JSON-LD and the "Opis stanowiska" section
 * come to the same text). But the block carries **no `url` and no `@id`**, exactly
 * like justjoin.it, so §3.1's rendered-title veto is the only stale-block guard
 * there is — and it needs a title AND a company read from the DOM. There is no
 * `#__NEXT_DATA__` on this board (App Router), so §3.2 does not arise.
 *
 * **What Tier 1 gets wrong:** `employmentType` is `"OTHER"` on every B2B posting
 * (3 of 8) — no contract type at all — and `"FULL_TIME"` on a posting whose own
 * card says B2B, where the board's four chips state the facts plainly. Those
 * chips are what this reads.
 *
 * **Signals (Spec 16 §4): this board publishes none.** No posted-date phrase, no
 * applicant count, no repost marker in the rendered text of any sampled posting
 * — `domScanner` will find nothing here, and that is a finding, not a gap to
 * revisit. (The "Nowa" badge exists only on the *recommendation* tiles, never on
 * the posting's own card.) Staleness is scored from JSON-LD's real dates instead.
 */

import type { ExtractedJobDraft } from '@/types/parse-job';
import {
  contractTypeFromText,
  firstChipText,
  firstText,
  parseSalaryText,
  sectionAfterHeading,
  seniorityFromText,
  workModeFromText,
} from '../dom';

/**
 * Postings live at `/oferta-pracy/<slug>`; the board's listings live one letter
 * away at `/oferty-pracy/<...>`. The registry dispatches on hostname alone, so a
 * listing would otherwise run this adapter and hand back its own `h1` ("Praca:
 * Wszystkie oferty - 46 117 ofert pracy") paired with the first tile's employer
 * — a real-looking posting that does not exist. Same guard as Bulldogjob's, for
 * the same reason.
 */
const POSTING_PATH = /\/oferta-pracy\//;

/** "Opis stanowiska" — the one section heading the posting body sits under. */
const DESCRIPTION_HEADING = /^\s*(job description|opis(\s+(oferty|stanowiska|pracy))?)\s*$/i;

/**
 * The board's four employment chips, each pinned to its full rendered text (see
 * `firstChipText`). The vocabulary is closed — these are the values its own
 * listing filters offer — so the patterns enumerate it rather than pattern-match
 * prose that might be part of a job title.
 */
const WORKLOAD_CHIP = /^(pe[łl]ny etat|niepe[łl]ny etat|kontrakt b2b)$/i;
const SENIORITY_CHIP =
  /^(praktyka|m[łl]odszy specjalista|specjalista|starszy specjalista|kierownik|dyrektor)\s*\/\s*(sta[żz]|junior|mid|senior|manager|c-level)$/i;
const WORK_MODE_CHIP = /^praca (stacjonarna|hybrydowa|(w pe[łl]ni )?zdalna|mobilna)$/i;
/**
 * The legal form, and **one form only**. The board also renders comma-joined
 * chips for postings open to several ("UoP, B2B") and a "Dowolna" for postings
 * open to any; neither matches, which is the point — theprotocol.it set the
 * precedent that a multi-value row is omitted rather than narrowed to whichever
 * value happens to be first. The workload chip below still applies in that case.
 */
const CONTRACT_FORM_CHIP =
  /^(uop|b2b|uz|umowa o prac[ęe]|umowa zlecenie|umowa o dzie[łl]o|umowa o sta[żz])$/i;

/** "16 000 - 22 000 PLN" / "5 457 PLN" — the card's salary line, currency and all. */
const SALARY_CHIP = /^\d[\d\s]*(-[\d\s]*\d)?\s*(PLN|EUR|USD|GBP|z[łl])$/i;

/** How far above the `h1` the posting's own card may be before we give up. */
const CARD_CLIMB_LIMIT = 6;

/**
 * The posting's own card — the scope every chip below is read from.
 *
 * This board renders a "Rekomendowane oferty" carousel of *other* postings whose
 * tiles carry the same four chips in the same vocabulary ("Starszy specjalista /
 * Senior", "B2B, Umowa zlecenie", "Pełny etat"). A document-wide `firstChipText`
 * therefore has 11 candidates per field on a typical page, and a posting that
 * omits one of its chips would silently borrow a stranger's.
 *
 * The carousel cannot be excluded by containment in a link (its tile link is an
 * absolutely-positioned *sibling* of the text, so the chips have no `<a>`
 * ancestor either), and every class on the page is build-hashed. What is left is
 * structure: walk up from the `h1` and stop at the first ancestor that carries a
 * work-mode chip. On all eight sampled postings that is three levels up and the
 * element found contains the title, the employer link, all four chips and the
 * salary — and never the carousel, which joins the tree further up.
 *
 * The climb stops at `<body>` as well as at the depth bound: the body contains
 * the carousel too, so an unbounded walk would "find" a card on any page whose
 * `h1` sits shallow — the exact failure the scoping exists to prevent, arrived at
 * from above rather than below.
 *
 * When no such ancestor is found, **no chips are read at all**. A page whose card
 * cannot be located is a page where the only chips on offer belong to someone
 * else's posting, and a gap is worth more than a stranger's facts (JSON-LD still
 * supplies what it has).
 */
function postingCard(doc: Document): Element | null {
  let element = doc.querySelector('h1')?.parentElement ?? null;
  for (let depth = 0; element && depth < CARD_CLIMB_LIMIT; depth += 1) {
    if (element === doc.body || element === doc.documentElement) return null;
    if (firstChipText(element, WORK_MODE_CHIP)) return element;
    element = element.parentElement;
  }
  return null;
}

/**
 * The contract type stated by the card's two contract chips together.
 *
 * They say different things: the legal form ("UoP" / "B2B" / "UZ") and the
 * workload ("Pełny etat" / "Niepełny etat" / "Kontrakt B2B"). `ContractType`
 * conflates the two, so which one wins has to be decided rather than assumed:
 *
 * - A **non-employment** form is the whole story — B2B is `contract`, a civil-law
 *   umowa zlecenie/o dzieło is `temporary` — and the hours it is worked do not
 *   change that. It wins even when the workload chip says "Pełny etat", which is
 *   the observed case (a full-time B2B posting is `contract`, not `full_time`).
 * - An **employment contract** says nothing about hours, and `full_time` vs
 *   `part_time` is exactly what our enum records there, so the workload chip
 *   refines it.
 * - When the form chip names several forms or "Dowolna" it does not match at all
 *   (see `CONTRACT_FORM_CHIP`) and the workload chip stands alone — an honest
 *   floor: the role is full- or part-time, we simply do not narrow the form.
 */
function contractTypeFrom(card: Element): ExtractedJobDraft['contract_type'] {
  const form = contractTypeFromText(firstChipText(card, CONTRACT_FORM_CHIP));
  const workload = contractTypeFromText(firstChipText(card, WORKLOAD_CHIP));
  return form === 'full_time' ? (workload ?? form) : (form ?? workload);
}

export function rocketJobsAdapter(doc: Document, url: string): Partial<ExtractedJobDraft> {
  const draft: Partial<ExtractedJobDraft> = {};
  if (!POSTING_PATH.test(url)) return draft;

  const title = firstText(doc, ['h1']);
  if (title) draft.title = title;

  // Same top-card shape as justjoin.it:
  // <a href="/oferty-pracy/wszystkie-lokalizacje?companies=X"><h2>X</h2></a>.
  // The `h2` also holds an icon, which contributes no text.
  const company = firstText(doc, ['a[href*="companies="] h2']);
  if (company) draft.company = company;

  // Identical to Tier 1's on all eight sampled postings; it exists for the case
  // where Tier 1 is absent or was vetoed as stale, when this is the whole draft.
  const description = sectionAfterHeading(doc, DESCRIPTION_HEADING);
  if (description) draft.description = description;

  const card = postingCard(doc);
  if (!card) return draft;

  // The board quotes B2B salaries net and employment salaries gross, on the line
  // below ("Netto miesięcznie - B2B"). `ExtractedJobDraft` has no field for that
  // distinction and Tier 1 publishes the same figures, so this records the range
  // the page shows and nothing more.
  const salary = parseSalaryText(firstChipText(card, SALARY_CHIP));
  if (salary.salary_min !== null) draft.salary_min = salary.salary_min;
  if (salary.salary_max !== null) draft.salary_max = salary.salary_max;
  if (salary.currency !== null) draft.currency = salary.currency;

  const contractType = contractTypeFrom(card);
  if (contractType) draft.contract_type = contractType;

  const seniority = seniorityFromText(firstChipText(card, SENIORITY_CHIP));
  if (seniority) draft.seniority = seniority;

  // "Praca mobilna" is in the anchor pattern but maps to nothing — our enum has
  // no field work — so those postings still get a located card (and their
  // seniority and contract chips) while `work_mode` stays an honest gap.
  const workMode = workModeFromText(firstChipText(card, WORK_MODE_CHIP));
  if (workMode) draft.work_mode = workMode;

  return draft;
}
