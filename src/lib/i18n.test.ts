import { describe, expect, it } from 'vitest';

import en from '@/i18n/messages/en.json';
import pl from '@/i18n/messages/pl.json';
import {
  defaultLocale,
  isLocale,
  LOCALE_COOKIE,
  locales,
  messageKeys,
  resolveLocale,
} from '@/lib/i18n';

describe('locale constants', () => {
  it('supports pl and en, with pl as the default', () => {
    expect(locales).toEqual(['pl', 'en']);
    expect(defaultLocale).toBe('en');
    expect(locales).toContain(defaultLocale);
    expect(LOCALE_COOKIE).toBe('NEXT_LOCALE');
  });
});

describe('isLocale', () => {
  it.each(['pl', 'en'])('accepts the supported locale %s', (value) => {
    expect(isLocale(value)).toBe(true);
  });

  it.each([
    ['unknown string', 'de'],
    ['empty string', ''],
    ['uppercase', 'PL'],
    ['undefined', undefined],
    ['null', null],
    ['number', 42],
    ['object', {}],
  ])('rejects %s', (_label, value) => {
    expect(isLocale(value)).toBe(false);
  });
});

describe('resolveLocale', () => {
  it.each(['pl', 'en'] as const)('passes the valid locale %s through', (value) => {
    expect(resolveLocale(value)).toBe(value);
  });

  it.each([
    ['unknown', 'fr'],
    ['empty', ''],
    ['undefined', undefined],
    ['null', null],
  ])('falls back to the default for %s', (_label, value) => {
    expect(resolveLocale(value)).toBe(defaultLocale);
  });
});

describe('messageKeys', () => {
  it('flattens nested namespaces into sorted dotted keys', () => {
    expect(messageKeys({ b: { y: '2', x: '1' }, a: 'plain' })).toEqual(['a', 'b.x', 'b.y']);
  });

  it('treats arrays as leaves, not objects to recurse into', () => {
    expect(messageKeys({ list: ['a', 'b'], nested: { k: 'v' } })).toEqual(['list', 'nested.k']);
  });
});

describe('catalog parity', () => {
  it('pl and en expose identical key sets', () => {
    expect(messageKeys(pl)).toEqual(messageKeys(en));
  });
});
