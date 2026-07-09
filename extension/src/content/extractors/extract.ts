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

export function extract(doc: Document, sourceUrl: string): ExtractionResult | null {
  const fromJsonLd = extractFromJsonLd(doc);
  const jsonLdDraft = fromJsonLd ? toDraft(fromJsonLd, sourceUrl) : null;
  if (jsonLdDraft) return result(jsonLdDraft, 'json-ld');

  const adapter: SiteAdapter | null = adapterForHost(hostOf(sourceUrl));
  if (adapter) {
    const adapterDraft = toDraft(adapter(doc), sourceUrl);
    if (adapterDraft) return result(adapterDraft, 'adapter');
  }

  return null;
}
