/**
 * Small DOM helpers shared by the site adapters (Spec 02 §5.2). Pure over a
 * `Document`, unit-tested in jsdom.
 */

/** First non-empty trimmed textContent among the selectors, or null. */
export function firstText(doc: Document, selectors: string[]): string | null {
  for (const selector of selectors) {
    const text = doc.querySelector(selector)?.textContent?.trim();
    if (text) return text;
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
 * Parse a salary label like "20 000 – 25 000 PLN" / "€90,000" into min/max/currency.
 * Groups digits (spaces/commas/dots as separators) and takes the low/high figures.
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

  const groups = text.match(/\d[\d\s., ]*\d|\d/g) ?? [];
  const numbers = groups
    .map((group) => Number(group.replace(/[\s., ]/g, '')))
    .filter((n) => Number.isFinite(n) && n > 0);

  if (numbers.length === 0) return { ...empty, currency };
  return { salary_min: Math.min(...numbers), salary_max: Math.max(...numbers), currency };
}
