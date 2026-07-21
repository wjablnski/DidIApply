import { describe, expect, it } from 'vitest';
import { createTranslator } from 'next-intl';

import en from './en.json';
import pl from './pl.json';

/**
 * Plural forms for the silence timer (Spec 10 §10).
 *
 * Tested against the catalogs directly rather than through a component, because
 * the risk here is not rendering — it is the *message strings*. Polish has three
 * plural forms and the form recurs by the **last digit**: `1 dzień`, `2–4 dni`,
 * `5+ dni`, and then `22 dni` but `25 dni`. Hand-rolling this in English (where
 * `one`/`other` is enough) and "adding Polish later" produces something that
 * reads as broken to the product's default audience, so the categories get an
 * explicit test at the boundaries where they change.
 */
const t = {
  pl: createTranslator({ locale: 'pl', messages: pl, namespace: 'job.silence' }),
  en: createTranslator({ locale: 'en', messages: en, namespace: 'job.silence' }),
};

describe('job.silence.cardLabel — Polish', () => {
  it.each([
    [1, '1 dzień ciszy'],
    [2, '2 dni ciszy'],
    [4, '4 dni ciszy'],
    [5, '5 dni ciszy'],
    [14, '14 dni ciszy'],
    [21, '21 dni ciszy'],
    // The last-digit rule: 22 takes `few`, 25 takes `many`, and both render "dni".
    [22, '22 dni ciszy'],
    [25, '25 dni ciszy'],
    [102, '102 dni ciszy'],
  ])('formats %i', (days, expected) => {
    expect(t.pl('cardLabel', { days })).toBe(expected);
  });
});

describe('job.silence.cardLabel — English', () => {
  it.each([
    [1, '1 day quiet'],
    [2, '2 days quiet'],
    [30, '30 days quiet'],
  ])('formats %i', (days, expected) => {
    expect(t.en('cardLabel', { days })).toBe(expected);
  });
});

describe('job.silence sentences', () => {
  it('pluralizes the applied sentence in both locales', () => {
    expect(t.en('sinceApplied', { days: 1 })).toContain('1 day');
    expect(t.en('sinceApplied', { days: 34 })).toContain('34 days');
    expect(t.pl('sinceApplied', { days: 1 })).toContain('1 dnia');
    expect(t.pl('sinceApplied', { days: 34 })).toContain('34 dni');
  });

});

describe('catalog parity', () => {
  it('defines every silence key in both locales', () => {
    const enKeys = Object.keys(en.job.silence).sort();
    const plKeys = Object.keys(pl.job.silence).sort();
    expect(plKeys).toEqual(enKeys);
  });
});
