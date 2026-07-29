import { describe, expect, it } from 'vitest';

import { apiHostPermission, DEFAULT_API_BASE, resolveApiBase } from './api-base';

describe('resolveApiBase', () => {
  it('falls back to the dev server when unset', () => {
    expect(resolveApiBase(undefined)).toBe(DEFAULT_API_BASE);
    expect(resolveApiBase(null)).toBe(DEFAULT_API_BASE);
    expect(resolveApiBase('')).toBe(DEFAULT_API_BASE);
    expect(resolveApiBase('   ')).toBe(DEFAULT_API_BASE);
  });

  it('keeps a deployed https origin', () => {
    expect(resolveApiBase('https://didiapply.vercel.app')).toBe('https://didiapply.vercel.app');
  });

  it('strips the trailing slash so `${base}/api/...` never doubles it', () => {
    expect(resolveApiBase('https://didiapply.vercel.app/')).toBe('https://didiapply.vercel.app');
  });

  it('keeps a non-default port and trims surrounding whitespace', () => {
    expect(resolveApiBase(' http://localhost:3001 ')).toBe('http://localhost:3001');
  });

  it('throws on a malformed value rather than silently shipping localhost', () => {
    expect(() => resolveApiBase('didiapply.vercel.app')).toThrow(/not a valid URL/);
  });

  it('rejects a non-http(s) scheme', () => {
    expect(() => resolveApiBase('chrome-extension://abc')).toThrow(/http\(s\)/);
    expect(() => resolveApiBase('javascript:alert(1)')).toThrow();
  });

  it('rejects a path, query or fragment — it would corrupt every request URL', () => {
    expect(() => resolveApiBase('https://didiapply.vercel.app/api')).toThrow(/no path or query/);
    expect(() => resolveApiBase('https://didiapply.vercel.app/?a=1')).toThrow(/no path or query/);
    expect(() => resolveApiBase('https://didiapply.vercel.app/#x')).toThrow(/no path or query/);
  });
});

describe('apiHostPermission', () => {
  it('produces the manifest match pattern for the origin', () => {
    expect(apiHostPermission('https://didiapply.vercel.app')).toBe(
      'https://didiapply.vercel.app/*',
    );
    expect(apiHostPermission(DEFAULT_API_BASE)).toBe('http://localhost:3000/*');
  });
});
