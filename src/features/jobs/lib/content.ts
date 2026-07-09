/**
 * Content normalization for the parse-job pipeline (Spec 02 §6).
 *
 * Pure, dependency-free helpers: turn captured HTML into readable text and pick
 * the best available content for the LLM. Kept out of the route handler so the
 * logic is unit-tested and the handler stays thin.
 */

import type { ParseJobRequest } from '@/types/parse-job';

const BLOCK_CLOSE = /<\/(p|div|li|ul|ol|section|article|header|footer|h[1-6]|tr)\s*>/gi;
const LINE_BREAK = /<br\s*\/?>/gi;

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
};

/** Strip scripts/styles/comments and tags from HTML, yielding collapsed plain text. */
export function htmlToText(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(LINE_BREAK, '\n')
    .replace(BLOCK_CLOSE, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_m, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&[a-z]+;/gi, (m) => ENTITIES[m.toLowerCase()] ?? m)
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Resolve the text the LLM should read: prefer the pre-extracted `rawText`,
 * otherwise sanitize `rawHtml`. Returns `null` when neither yields content
 * (→ the route responds `422 unparseable_content`).
 */
export function resolveContent(req: Pick<ParseJobRequest, 'rawText' | 'rawHtml'>): string | null {
  const fromText = req.rawText?.trim();
  if (fromText) return fromText;

  const fromHtml = req.rawHtml ? htmlToText(req.rawHtml) : '';
  return fromHtml.length > 0 ? fromHtml : null;
}
