/**
 * DOM scanning (Spec 03 §2, §4) — locate the job-title node, extract the minimal
 * posting text (scripts/styles stripped), and detect posted-date / applicant
 * signals. Pure functions over a `Document`; unit-tested in jsdom. The content
 * script never sends more than the text below.
 */

export interface PageSignals {
  postedDateText?: string;
  applicantCountText?: string;
}

export interface ScanResult {
  rawText: string;
  pageTitle: string;
  signals: PageSignals;
}

const TITLE_SELECTORS = [
  '.jobs-unified-top-card__job-title',
  '[data-testid*="jobTitle" i]',
  'h1[class*="title" i]',
  '.job-title',
  'h1',
];

const MAX_TEXT = 20_000;
const POSTED_RE =
  /\b(?:posted\s+)?(?:\d+\s+(?:hour|day|week|month)s?\s+ago|just\s+posted|today|yesterday)\b/i;
const APPLICANTS_RE = /\b(?:over\s+)?\d[\d,]*\+?\s+applicants?\b/i;

/** First non-empty element matching our title selectors, or null. */
export function findTitleElement(doc: Document): Element | null {
  for (const selector of TITLE_SELECTORS) {
    const el = doc.querySelector(selector);
    if (el && (el.textContent ?? '').trim().length > 0) return el;
  }
  return null;
}

/** Body text with scripts/styles removed, whitespace collapsed, and capped. */
export function extractText(doc: Document): string {
  if (!doc.body) return '';
  const clone = doc.body.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('script, style, noscript').forEach((node) => node.remove());
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
}

/** Pull posted-date / applicant-count phrases out of the posting text. */
export function detectSignals(text: string): PageSignals {
  const signals: PageSignals = {};
  const posted = text.match(POSTED_RE);
  if (posted) signals.postedDateText = posted[0];
  const applicants = text.match(APPLICANTS_RE);
  if (applicants) signals.applicantCountText = applicants[0];
  return signals;
}

export function scanPage(doc: Document): ScanResult {
  const rawText = extractText(doc);
  const titleEl = findTitleElement(doc);
  const pageTitle = (titleEl?.textContent ?? doc.title ?? '').trim().slice(0, 500);
  return { rawText, pageTitle, signals: detectSignals(rawText) };
}
