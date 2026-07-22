/**
 * Small DOM helpers shared by the site adapters (Spec 02 §5.2). Pure over a
 * `Document`, unit-tested in jsdom.
 */

import type { ContractType, Seniority, WorkMode } from '@/types/job';

/** First non-empty trimmed textContent among the selectors, or null. */
export function firstText(doc: Document, selectors: string[]): string | null {
  for (const selector of selectors) {
    const text = doc.querySelector(selector)?.textContent?.trim();
    if (text) return text;
  }
  return null;
}

/** Elements that imply a line break; anything else is inline. */
const BLOCK_TAGS = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'BR', 'DD', 'DIV', 'DL', 'DT',
  'FIGURE', 'FOOTER', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI',
  'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TR', 'UL',
]);

/**
 * Text of an element with block structure preserved as newlines.
 *
 * Raw `textContent` concatenates without separators, so a job description built
 * from `<p>`/`<ul>`/`<li>` comes out as one run-on string
 * ("Twój zakres obowiązkówprojektowanie i wdrażanie…"). Descriptions are the one
 * field where that structure carries meaning, so they use this instead.
 */
export function blockText(el: Element | null | undefined): string | null {
  if (!el) return null;

  const parts: string[] = [];
  const walk = (node: Node): void => {
    if (node.nodeType === 3 /* TEXT_NODE */) {
      const text = node.textContent ?? '';
      if (text.trim()) parts.push(text);
      return;
    }
    if (node.nodeType !== 1 /* ELEMENT_NODE */) return;
    const isBlock = BLOCK_TAGS.has((node as Element).tagName);
    if (isBlock) parts.push('\n');
    for (const child of Array.from(node.childNodes)) walk(child);
    if (isBlock) parts.push('\n');
  };
  walk(el);

  const text = parts
    .join('')
    .replace(/[ \t ]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
  return text || null;
}

/** `blockText` of the first matching selector — for structured fields (descriptions). */
export function firstBlockText(doc: Document, selectors: string[]): string | null {
  for (const selector of selectors) {
    const text = blockText(doc.querySelector(selector));
    if (text) return text;
  }
  return null;
}

const HEADING_SELECTOR = 'h1, h2, h3, h4, h5, h6';

/**
 * `blockText` of the element that follows a heading whose own text matches
 * `pattern`. Some boards (justjoin.it) render the description in a container
 * whose classes are build-hashed — the section heading's text is the one stable
 * anchor left to select by, and CSS cannot match on text.
 */
export function sectionAfterHeading(doc: Document, pattern: RegExp): string | null {
  for (const heading of Array.from(doc.querySelectorAll(HEADING_SELECTOR))) {
    if (!pattern.test(heading.textContent?.trim() ?? '')) continue;
    const text = blockText(heading.nextElementSibling);
    if (text) return text;
  }
  return null;
}

/**
 * Map a Polish/English contract-type label ("| B2B contract", "umowa o pracę",
 * "umowa zlecenie") onto our `ContractType` enum. `contract` is reserved for
 * B2B — civil-law umowa zlecenie/o dzieło read as `temporary` so the "Kontrakt
 * B2B" label stays truthful. Unknown → null (an extraction gap, not a guess).
 */
export function contractTypeFromText(text: string | null | undefined): ContractType | null {
  if (!text) return null;
  const t = text.toLowerCase();
  if (/b2b/.test(t)) return 'contract';
  // `uop` is the abbreviation NoFluffJobs prints in its salary block ("… PLN
  // brutto miesięcznie (UoP)"); bounded so it cannot fire inside another word.
  if (/(umowa o prac|\buop\b|employment contract|contract of employment|permanent)/.test(t)) return 'full_time';
  if (/(zleceni|o dzie[łl]o|mandate)/.test(t)) return 'temporary';
  if (/(zast[ęe]pstw|tymczasow|temporary)/.test(t)) return 'temporary';
  if (/(sta[żz]|praktyk|intern)/.test(t)) return 'internship';
  if (/(cz[ęe][śs][ćc] etatu|part[\s-]?time|niepe[łl]ny etat)/.test(t)) return 'part_time';
  if (/(pe[łl]ny etat|full[\s-]?time)/.test(t)) return 'full_time';
  return null;
}

/**
 * Map a Polish/English seniority label onto our enum. Order matters: "starszy
 * specjalista" must resolve as senior before the bare "specjalista" → mid rule,
 * and everything above senior (expert, manager, director, C-level) is `lead`.
 */
export function seniorityFromText(text: string | null | undefined): Seniority | null {
  if (!text) return null;
  const t = text.toLowerCase();
  if (/(intern|praktyk|sta[żz]y?st|trainee)/.test(t)) return 'intern';
  if (/(c-level|expert|ekspert|lead|head|kierownik|manager|mened[żz]er|dyrektor|director|executive|principal)/.test(t)) return 'lead';
  if (/(senior|starszy)/.test(t)) return 'senior';
  if (/(junior|m[łl]odszy|asystent|entry)/.test(t)) return 'junior';
  if (/(\bmid\b|regular|specjalist)/.test(t)) return 'mid';
  return null;
}

/**
 * Map a Polish/English work-mode label onto our enum. Mixed labels
 * ("3 onsite / 2 remote") and explicit hybrid win before the pure modes.
 */
export function workModeFromText(text: string | null | undefined): WorkMode | null {
  if (!text) return null;
  const t = text.toLowerCase();
  const remote = /(remote|zdaln|home office)/.test(t);
  // "office" alone is on-site, but "home office" is remote — don't double-count.
  const onsite = /(on-?site|stacjonarn|na miejscu|w biurze|(?<!home\s)office\b)/.test(t);
  if (/(hybrid|hybryd)/.test(t) || (remote && onsite)) return 'hybrid';
  if (remote) return 'remote';
  if (onsite) return 'on_site';
  return null;
}

/**
 * First leaf element (no child elements) whose whole trimmed text matches
 * `pattern`. For boards whose employment chips carry only build-hashed classes
 * (justjoin.it "B2B" / "Mid" / "Hybrid" MUI boxes): the chip's exact text is the
 * one stable anchor, and full-string matching keeps e.g. the company name
 * "B2Bnetwork" or a description sentence from qualifying.
 */
export function firstChipText(
  root: Document | Element,
  pattern: RegExp,
  maxLength = 40,
): string | null {
  for (const el of Array.from(root.querySelectorAll('div, span, p, li'))) {
    if (el.childElementCount > 0) continue;
    const text = el.textContent?.trim();
    if (text && text.length <= maxLength && pattern.test(text)) return text;
  }
  return null;
}

export interface SalaryParts {
  salary_min: number | null;
  salary_max: number | null;
  currency: string | null;
}

const CURRENCY_WORDS: Array<[RegExp, string]> = [
  [/\bPLN\b|zł/i, 'PLN'],
  [/\bEUR\b|€/i, 'EUR'],
  [/\bUSD\b|\$/i, 'USD'],
  [/\bGBP\b|£/i, 'GBP'],
];

/**
 * Digit groups that are standalone amounts — not digits embedded in a word.
 * The lookarounds keep "B2B", "S24" or "24/7" from contributing figures:
 * pracuj.pl renders "… zł net (+ VAT) / hr. | B2B contract" in one container,
 * and the naked-digit fallback used to read that "2" as salary_min.
 */
const AMOUNT_RE = /(?<![\p{L}\d])\d(?:[\d\s.,]*\d)?(?![\p{L}\d])/gu;

/**
 * One digit group → number. A trailing comma/dot with 1–2 digits is a decimal
 * part ("140,00" → 140, "1 951,16" → 1951.16); every other comma/dot/space is a
 * thousands separator ("1,000" → 1000, "18 000" → 18000). Stripping all
 * separators blindly used to turn hourly "180,00" into 18 000.
 */
function parseAmount(group: string): number | null {
  const compact = group.replace(/\s/g, '');
  const decimal = compact.match(/^(.*?)[.,](\d{1,2})$/);
  const intPart = (decimal ? decimal[1] : compact).replace(/[.,]/g, '');
  if (!/^\d+$/.test(intPart)) return null;
  const n = Number(decimal ? `${intPart}.${decimal[2]}` : intPart);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Parse a salary label like "20 000 – 25 000 PLN" / "€90,000" / "140,00 – 180,00 zł"
 * into min/max/currency, taking the low/high of every standalone figure.
 */
export function parseSalaryText(text: string | null | undefined): SalaryParts {
  const empty: SalaryParts = { salary_min: null, salary_max: null, currency: null };
  if (!text) return empty;

  let currency: string | null = null;
  for (const [pattern, code] of CURRENCY_WORDS) {
    if (pattern.test(text)) {
      currency = code;
      break;
    }
  }

  const numbers = (text.match(AMOUNT_RE) ?? [])
    .map(parseAmount)
    .filter((n): n is number => n !== null);

  if (numbers.length === 0) return { ...empty, currency };
  return { salary_min: Math.min(...numbers), salary_max: Math.max(...numbers), currency };
}
