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

function normalize(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * True when the rendered page contradicts the JSON-LD block — evidence that the
 * block is stale (left behind by SPA navigation) rather than describing the
 * posting the user is looking at.
 *
 * Requires the adapter to have read a *complete* posting (title **and** company)
 * before it may veto structured data, so a weak or over-broad selector can't
 * discard good JSON-LD on a page it simply misread.
 */
export function domContradictsJsonLd(
  jsonLd: Partial<ExtractedJobDraft>,
  fromAdapter: Partial<ExtractedJobDraft> | null,
): boolean {
  if (!fromAdapter?.title || !fromAdapter.company || !jsonLd.title) return false;
  return normalize(fromAdapter.title) !== normalize(jsonLd.title);
}

export function extract(doc: Document, sourceUrl: string): ExtractionResult | null {
  const adapter: SiteAdapter | null = adapterForHost(hostOf(sourceUrl));
  const fromAdapter = adapter ? adapter(doc, sourceUrl) : null;
  const fromJsonLd = extractFromJsonLd(doc, sourceUrl);

  // Tier 1 wins, but is merged rather than used all-or-nothing: boards routinely
  // publish a JobPosting node that omits fields their page markup does have
  // (pracuj.pl ships no description in its JSON-LD), and returning early there
  // silently dropped data the adapter could supply.
  //
  // Unless the DOM says the block is about another posting — then it is stale and
  // every field in it is wrong, so it is discarded rather than merged.
  if (fromJsonLd && !domContradictsJsonLd(fromJsonLd, fromAdapter)) {
    const merged = fromAdapter ? mergeDrafts(fromJsonLd, fromAdapter) : fromJsonLd;
    const draft = toDraft(merged, sourceUrl);
    if (draft) return result(draft, 'json-ld');
  }

  if (fromAdapter) {
    const adapterDraft = toDraft(fromAdapter, sourceUrl);
    if (adapterDraft) return result(adapterDraft, 'adapter');
  }

  return null;
}
