import { describe, expect, it } from 'vitest';

import { DEFAULT_REDIRECT, safeRedirect } from './redirect';

/**
 * An open redirect on an auth callback is worth more than a normal one: the link
 * genuinely comes from us and passes through our domain, so a phishing page is
 * reached by clicking a real email from the real product.
 */
describe('safeRedirect', () => {
  it('allows the paths the flow actually uses', () => {
    expect(safeRedirect('/dashboard')).toBe('/dashboard');
    expect(safeRedirect('/reset-password/confirm')).toBe('/reset-password/confirm');
  });

  it('keeps a query string on an allowed path', () => {
    expect(safeRedirect('/dashboard?job=abc')).toBe('/dashboard?job=abc');
  });

  it.each([
    ['an absolute URL', 'https://evil.example'],
    ['a protocol-relative URL — `startsWith("/")` alone accepts this', '//evil.example'],
    ['a backslash protocol-relative URL', '/\\evil.example'],
    ['a scheme-only payload', 'javascript:alert(1)'],
    ['a path that is not on the allow-list', '/some/other/page'],
    ['an empty value', ''],
    ['null', null],
    ['undefined', undefined],
  ])('falls back for %s', (_label, next) => {
    expect(safeRedirect(next)).toBe(DEFAULT_REDIRECT);
  });

  it('is not fooled by an allow-listed path used as a prefix', () => {
    // `/dashboard.evil.example` starts with an allowed string but is not it.
    expect(safeRedirect('/dashboard.evil.example')).toBe(DEFAULT_REDIRECT);
    expect(safeRedirect('/loginx')).toBe(DEFAULT_REDIRECT);
  });
});
