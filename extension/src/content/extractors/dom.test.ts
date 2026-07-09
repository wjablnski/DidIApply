import { describe, expect, it } from 'vitest';

import { firstText, parseSalaryText } from './dom';

function doc(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('firstText', () => {
  it('returns the first non-empty trimmed match', () => {
    expect(firstText(doc('<h1></h1><h2>  Acme  </h2>'), ['h1', 'h2'])).toBe('Acme');
  });
  it('returns null when nothing matches', () => {
    expect(firstText(doc('<p>x</p>'), ['h1', '.missing'])).toBeNull();
  });
});

describe('parseSalaryText', () => {
  it('parses a range with a currency word', () => {
    expect(parseSalaryText('20 000 – 25 000 PLN')).toEqual({
      salary_min: 20000,
      salary_max: 25000,
      currency: 'PLN',
    });
  });
  it('parses a single figure with a symbol', () => {
    expect(parseSalaryText('€90,000')).toEqual({ salary_min: 90000, salary_max: 90000, currency: 'EUR' });
  });
  it('detects zł as PLN', () => {
    expect(parseSalaryText('12 000 zł').currency).toBe('PLN');
  });
  it('returns empty for null, undefined, or no numbers', () => {
    const empty = { salary_min: null, salary_max: null, currency: null };
    expect(parseSalaryText(null)).toEqual(empty);
    expect(parseSalaryText(undefined)).toEqual(empty);
    expect(parseSalaryText('competitive')).toEqual(empty);
  });
  it('keeps the currency even when no figure is present', () => {
    expect(parseSalaryText('USD, negotiable')).toEqual({ salary_min: null, salary_max: null, currency: 'USD' });
  });
});
