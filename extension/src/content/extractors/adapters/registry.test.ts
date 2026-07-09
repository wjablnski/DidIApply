import { describe, expect, it } from 'vitest';

import { adapterForHost } from './registry';
import { justJoinItAdapter } from './justjoinit';
import { pracujPlAdapter } from './pracujpl';

describe('adapterForHost', () => {
  it('resolves the registered adapters, including subdomains', () => {
    expect(adapterForHost('justjoin.it')).toBe(justJoinItAdapter);
    expect(adapterForHost('www.pracuj.pl')).toBe(pracujPlAdapter);
    expect(adapterForHost('IT.PRACUJ.PL')).toBe(pracujPlAdapter);
  });

  it('returns null for an unregistered host', () => {
    expect(adapterForHost('linkedin.com')).toBeNull();
  });
});
