import { describe, expect, it } from 'vitest';

import { adapterForHost } from './registry';
import { justJoinItAdapter } from './justjoinit';
import { linkedInAdapter } from './linkedin';
import { noFluffJobsAdapter } from './nofluffjobs';
import { pracujPlAdapter } from './pracujpl';
import { theProtocolAdapter } from './theprotocol';

describe('adapterForHost', () => {
  it('resolves the registered adapters, including subdomains', () => {
    expect(adapterForHost('justjoin.it')).toBe(justJoinItAdapter);
    expect(adapterForHost('www.pracuj.pl')).toBe(pracujPlAdapter);
    expect(adapterForHost('IT.PRACUJ.PL')).toBe(pracujPlAdapter);
    expect(adapterForHost('www.linkedin.com')).toBe(linkedInAdapter);
    expect(adapterForHost('nofluffjobs.com')).toBe(noFluffJobsAdapter);
    expect(adapterForHost('www.nofluffjobs.com')).toBe(noFluffJobsAdapter);
    expect(adapterForHost('theprotocol.it')).toBe(theProtocolAdapter);
    expect(adapterForHost('www.theprotocol.it')).toBe(theProtocolAdapter);
  });

  it('returns null for an unregistered host', () => {
    expect(adapterForHost('example.com')).toBeNull();
  });
});
