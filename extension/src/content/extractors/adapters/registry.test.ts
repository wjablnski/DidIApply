import { describe, expect, it } from 'vitest';

import { adapterForHost } from './registry';
import { justJoinItAdapter } from './justjoinit';
import { linkedInAdapter } from './linkedin';
import { noFluffJobsAdapter } from './nofluffjobs';
import { pracujPlAdapter } from './pracujpl';

describe('adapterForHost', () => {
  it('resolves the registered adapters, including subdomains', () => {
    expect(adapterForHost('justjoin.it')).toBe(justJoinItAdapter);
    expect(adapterForHost('www.pracuj.pl')).toBe(pracujPlAdapter);
    expect(adapterForHost('IT.PRACUJ.PL')).toBe(pracujPlAdapter);
    expect(adapterForHost('www.linkedin.com')).toBe(linkedInAdapter);
    expect(adapterForHost('nofluffjobs.com')).toBe(noFluffJobsAdapter);
    expect(adapterForHost('www.nofluffjobs.com')).toBe(noFluffJobsAdapter);
  });

  it('returns null for an unregistered host', () => {
    expect(adapterForHost('example.com')).toBeNull();
  });
});
