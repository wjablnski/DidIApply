/**
 * Deterministic extraction orchestrator (Spec 02 §5–§6): Tier 1 JSON-LD, then a
 * Tier 2 site adapter. Returns a full `ExtractedJobDraft` + which tier produced
 * it + a completeness score, or null when neither yields a title AND company
 * (the extension then does not offer to save). Pure over a `Document`.
 */

import type { ExtractedJobDraft, ExtractorKind } from '@/types/parse-job';
import { jobCompleteness } from '@/types/completeness';
import { extractFromJsonLd } from './jsonLd';
import { adapterForHost, type SiteAdapter } from './adapters/registry';

export interface ExtractionResult {
  draft: ExtractedJobDraft;
  extractor: ExtractorKind;
  completeness: number;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

/** Fill a partial into a full draft, or null when title/company are missing. */
function toDraft(partial: Partial<ExtractedJobDraft>, fallbackUrl: string): ExtractedJobDraft | null {
  const title = partial.title?.trim();
  const company = partial.company?.trim();
  if (!title || !company) return null;
  return {
    title,
    company,
    salary_min: partial.salary_min ?? null,
    salary_max: partial.salary_max ?? null,
    currency: partial.currency ?? null,
    work_mode: partial.work_mode ?? null,
    contract_type: partial.contract_type ?? null,
    seniority: partial.seniority ?? null,
    description: partial.description ?? null,
    url: partial.url ?? fallbackUrl,
    postedAt: partial.postedAt ?? null,
    validThrough: partial.validThrough ?? null,
  };
}

function result(draft: ExtractedJobDraft, extractor: ExtractorKind): ExtractionResult {
  return { draft, extractor, completeness: jobCompleteness(draft) };
}

/**
 * Fill gaps in `base` from `fallback`; a null/blank value counts as a gap.
 * Tier 1 stays authoritative field-by-field — the adapter only supplies what
 * JSON-LD omitted.
 */
export function mergeDrafts(
  base: Partial<ExtractedJobDraft>,
  fallback: Partial<ExtractedJobDraft>,
): Partial<ExtractedJobDraft> {
  const merged: Partial<ExtractedJobDraft> = { ...base };
  for (const [key, value] of Object.entries(fallback)) {
    if (value == null) continue;
    const current = merged[key as keyof ExtractedJobDraft];
    const isGap = current == null || (typeof current === 'string' && current.trim() === '');
    if (isGap) (merged as Record<string, unknown>)[key] = value;
  }
  return merged;
}

/**
 * The one field where Tier 1 does **not** get the last word.
 *
 * The rule, stated once: **the salary we save has to be a range the posting
 * actually shows.** Spec 11 presents extracted fields as a record of what was
 * published, and a `baseSalary` is a machine summary a board is free to compute
 * however it likes. Two ways it goes wrong have been observed, and neither is
 * the adapter's to fix — `mergeDrafts` gives Tier 1 priority field by field, so
 * a correct rendered range is discarded as a non-gap before anyone sees it:
 *
 * 1. **Collapsed onto an arbitrary period.** NoFluffJobs publishes `150 / Hour`
 *    or `340000 / Year` for postings whose own page reads "20 160 – 25 200 PLN
 *    monthly" and "20 000 – 28 333 PLN monthly".
 * 2. **Blended across two contract blocks.** Bulldogjob publishes
 *    13 000 – 26 400 / month for a posting that renders 13 000 – 22 000 / month
 *    (employment contract) and 135 – 165 / hour (B2B): the minimum of one block
 *    and the maximum of the other, converted. That is exactly the mix Spec 16
 *    §6.1 forbids adapters from making, committed by the board itself, and its
 *    fingerprint is that Tier 1 agrees with the rendered block on **one**
 *    endpoint and departs from it on the other.
 *
 * So when the adapter read a genuine range off the rendered page and Tier 1's
 * figures are either collapsed to a point or share exactly one endpoint with it,
 * the rendered range wins — taken whole (min, max and currency together) so the
 * two sources are never interleaved.
 *
 * Everything else is left alone, deliberately. A Tier 1 range that matches the
 * adapter's needs no help; one that shares *neither* endpoint is not a blend but
 * a flat disagreement, where nothing has been proved about which source is
 * right, and Tier 1 keeps the field. The rule also cannot fire when the adapter
 * itself read a single figure.
 */
export function preferRenderedRange(
  merged: Partial<ExtractedJobDraft>,
  fromAdapter: Partial<ExtractedJobDraft> | null,
): Partial<ExtractedJobDraft> {
  const { salary_min: min, salary_max: max, currency } = fromAdapter ?? {};
  if (min == null || max == null || min === max) return merged;

  const { salary_min: tier1Min, salary_max: tier1Max } = merged;
  if (tier1Min == null || tier1Max == null) return merged;

  const collapsed = tier1Min === tier1Max;
  const blended = (tier1Min === min) !== (tier1Max === max);
  if (!collapsed && !blended) return merged;

  return { ...merged, salary_min: min, salary_max: max, currency: currency ?? null };
}

/**
 * The second field where Tier 1 does not get the last word — and, like the first,
 * only when the rendered page can be *proved* to lose nothing.
 *
 * A board's JSON-LD `description` is routinely a **fragment** of the posting.
 * NoFluffJobs publishes only the "Opis oferty" section in it, while the page also
 * renders the requirements and the daily tasks — most of what a job seeker needs.
 * Merged field by field the fragment wins, so the saved job silently omits them.
 *
 * The rendered text replaces it only when Tier 1's version **adds nothing**:
 * - it appears verbatim inside the rendered text (a strict subset — the rendered
 *   version says everything it said and more), or
 * - it is nothing but the posting's own title, which is a description in name only.
 *
 * Comparison ignores whitespace entirely. The two serialisations disagree about
 * exactly that and nothing else: `stripHtml` turns every tag into a space, while
 * `blockText` breaks on block tags only — so `<b>Tech stack:</b>Kubernetes` reads
 * "Tech stack: Kubernetes" from JSON-LD and "Tech stack:Kubernetes" from the DOM.
 * On ten sampled postings that difference, and only that difference, is what a
 * whitespace-sensitive comparison would have tripped over.
 *
 * When neither test passes the two texts genuinely differ, we cannot show the
 * rendered one is a superset, and Tier 1 keeps the field.
 */
export function preferRenderedDescription(
  merged: Partial<ExtractedJobDraft>,
  fromAdapter: Partial<ExtractedJobDraft> | null,
): Partial<ExtractedJobDraft> {
  const rendered = fromAdapter?.description?.trim();
  const current = merged.description?.trim();
  if (!rendered || !current) return merged;

  const signature = (text: string): string => text.replace(/\s+/g, '').toLowerCase();
  const tier1 = signature(current);
  const addsNothing =
    signature(rendered).includes(tier1) ||
    (merged.title != null && signature(merged.title) === tier1);

  return addsNothing ? { ...merged, description: rendered } : merged;
}

export function extract(doc: Document, sourceUrl: string): ExtractionResult | null {
  const adapter: SiteAdapter | null = adapterForHost(hostOf(sourceUrl));
  const fromAdapter = adapter ? adapter(doc, sourceUrl) : null;

  // The rendered page may only veto structured data when the adapter read a
  // *complete* posting (title AND company) — a weak or over-broad selector can't
  // discard good JSON-LD on a page it simply misread. Passed per node so that a
  // fresh block appended after SPA navigation can still win over a stale one.
  const renderedTitle = fromAdapter?.title && fromAdapter.company ? fromAdapter.title : undefined;
  const fromJsonLd = extractFromJsonLd(doc, sourceUrl, renderedTitle);

  // Tier 1 wins, but is merged rather than used all-or-nothing: boards routinely
  // publish a JobPosting node that omits fields their page markup does have
  // (pracuj.pl ships no description in its JSON-LD), and returning early there
  // silently dropped data the adapter could supply. Stale nodes (wrong url or a
  // title the DOM contradicts) were already skipped inside extractFromJsonLd —
  // every field in those belongs to another posting, so they are never merged.
  if (fromJsonLd) {
    // The two documented exceptions to Tier-1 primacy, applied after the merge so
    // they act on the field as it would otherwise have been saved. Each one is
    // narrow and each one refuses to fire unless the rendered page is provably
    // the fuller source — see their comments and Spec 16 §6.1.
    let merged = fromAdapter ? mergeDrafts(fromJsonLd, fromAdapter) : fromJsonLd;
    merged = preferRenderedRange(merged, fromAdapter);
    merged = preferRenderedDescription(merged, fromAdapter);

    const draft = toDraft(merged, sourceUrl);
    if (draft) return result(draft, 'json-ld');
  }

  if (fromAdapter) {
    const adapterDraft = toDraft(fromAdapter, sourceUrl);
    if (adapterDraft) return result(adapterDraft, 'adapter');
  }

  return null;
}
