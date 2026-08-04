import { describe, expect, it } from 'vitest';

import { buildCsp, buildNonce, CSP_NONCE_HEADER } from './csp';

describe('buildNonce', () => {
  it('returns a non-empty base64 string', () => {
    const nonce = buildNonce();
    expect(nonce.length).toBeGreaterThan(0);
    expect(() => atob(nonce)).not.toThrow();
  });

  it('returns a distinct value on every call', () => {
    const nonces = new Set(Array.from({ length: 20 }, () => buildNonce()));
    expect(nonces.size).toBe(20);
  });
});

describe('buildCsp', () => {
  const nonce = 'test-nonce-value';
  const supabaseUrl = 'https://abcdefgh.supabase.co';

  it('carries the nonce and strict-dynamic in script-src', () => {
    const csp = buildCsp(nonce, supabaseUrl);
    expect(csp).toContain(`'nonce-${nonce}'`);
    expect(csp).toContain(`'strict-dynamic'`);
  });

  it('denies framing entirely', () => {
    const csp = buildCsp(nonce, supabaseUrl);
    expect(csp).toContain(`frame-ancestors 'none'`);
  });

  it('allows connect-src to the derived Supabase origin, not the full URL', () => {
    const csp = buildCsp(nonce, supabaseUrl);
    expect(csp).toContain('connect-src');
    expect(csp).toContain('https://abcdefgh.supabase.co');
  });

  it('derives the origin from a Supabase URL carrying a path', () => {
    const csp = buildCsp(nonce, 'https://abcdefgh.supabase.co/some/path?x=1');
    expect(csp).toContain(`connect-src 'self' https://abcdefgh.supabase.co`);
  });

  it('restricts object-src, base-uri and form-action to self/none', () => {
    const csp = buildCsp(nonce, supabaseUrl);
    expect(csp).toContain(`object-src 'none'`);
    expect(csp).toContain(`base-uri 'self'`);
    expect(csp).toContain(`form-action 'self'`);
  });
});

describe('CSP_NONCE_HEADER', () => {
  it('is a stable lowercase header name', () => {
    expect(CSP_NONCE_HEADER).toBe('x-nonce');
  });
});
