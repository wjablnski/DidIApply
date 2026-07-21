/**
 * DOM scanning (Spec 03 §2, §4) — locate the job-title node, extract the minimal
 * posting text (scripts/styles stripped), and detect posted-date / applicant
 * signals. Pure functions over a `Document`; unit-tested in jsdom. The content
 * script never sends more than the text below.
 */

export interface PageSignals {
  postedDateText?: string;
  applicantCountText?: string;
  repostHint?: boolean;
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

// Polish boards and the Polish LinkedIn UI write dates as "4 miesiące temu",
// "2 tyg. temu", "23 godz. temu" — the English-only patterns silently missed
// them, so staleness/applicant rules never fired on exactly the pages Polish
// users browse. Units cover full + abbreviated forms in both languages.
const UNITS =
  String.raw`(?:minut\w*|min\.?|hours?|godzin\w*|godz\.?|days?|dni|dzie[ńn]|weeks?|tygodni\w*|tydzie[ńn]|tyg\.?|months?|miesi[ąa]c\w*|mies\.?|years?|lat(?:a)?|rok)`;
const POSTED_RE = new RegExp(
  String.raw`(?:\d+\s*${UNITS}\s*(?:ago|temu)` +
    String.raw`|(?:a|one)\s+(?:week|month|year)\s+ago` +
    String.raw`|(?:tydzie[ńn]|miesi[ąa]c|rok)\s+temu` +
    String.raw`|just\s+posted|today|yesterday|wczoraj|dzisiaj|dziś|przed\s+chwil[ąa])`,
  'gi',
);
const APPLICANTS_RE =
  /(?:over\s+|ponad\s+)?\d[\d,.]*\+?\s*(?:applicants?|kandydat(?:[oó]w)?|os[oó]b\s+aplikowa[łl]o)/i;
const REPOST_RE = /(?:\breposted\b|ponownie\s+opublikowan\w*)/i;
/** How far before the chosen date phrase to look for a "reposted" marker. */
const REPOST_WINDOW = 40;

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

/**
 * Pull posted-date / applicant-count / repost phrases out of the posting text.
 *
 * On list+detail SPAs (LinkedIn search) the body text contains a date phrase for
 * every card in the list, and the first one belongs to someone else's posting.
 * The applicant count appears only in the opened job's top card, so when
 * present, the date phrase nearest *before* it is the open posting's own — fall
 * back to the first match otherwise.
 */
export function detectSignals(text: string): PageSignals {
  const signals: PageSignals = {};

  const applicants = text.match(APPLICANTS_RE);
  if (applicants) signals.applicantCountText = applicants[0];

  const dates = Array.from(text.matchAll(POSTED_RE));
  if (dates.length > 0) {
    let chosen = dates[0];
    if (applicants?.index !== undefined) {
      for (const match of dates) {
        if (match.index > applicants.index) break;
        chosen = match;
      }
    }
    signals.postedDateText = chosen[0];
    // "Reposted 2 weeks ago" / "Ponownie opublikowano 2 tyg. temu" — only trust
    // a repost marker ending immediately before the chosen date phrase, so a
    // list card's repost label elsewhere in the text can't taint the open one.
    const before = text.slice(Math.max(0, chosen.index - REPOST_WINDOW), chosen.index);
    const repost = REPOST_RE.exec(before);
    if (repost && repost.index + repost[0].length >= before.length - 2) {
      signals.repostHint = true;
    }
  }

  return signals;
}

export function scanPage(doc: Document): ScanResult {
  const rawText = extractText(doc);
  const titleEl = findTitleElement(doc);
  const pageTitle = (titleEl?.textContent ?? doc.title ?? '').trim().slice(0, 500);
  return { rawText, pageTitle, signals: detectSignals(rawText) };
}
