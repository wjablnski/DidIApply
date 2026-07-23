import { describe, expect, it } from 'vitest';

import { adapterForHost } from './registry';
import { bulldogjobAdapter } from './bulldogjob';
import { indeedAdapter } from './indeed';
import { justJoinItAdapter } from './justjoinit';
import { linkedInAdapter } from './linkedin';
import { noFluffJobsAdapter } from './nofluffjobs';
import { pracujPlAdapter } from './pracujpl';
import { rocketJobsAdapter } from './rocketjobs';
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
    // Bulldogjob is one board on two domains — both are the same adapter.
    expect(adapterForHost('bulldogjob.pl')).toBe(bulldogjobAdapter);
    expect(adapterForHost('www.bulldogjob.pl')).toBe(bulldogjobAdapter);
    expect(adapterForHost('bulldogjob.com')).toBe(bulldogjobAdapter);
    expect(adapterForHost('www.bulldogjob.com')).toBe(bulldogjobAdapter);
    // RocketJobs is justjoin.it's sibling board, but not its adapter.
    expect(adapterForHost('rocketjobs.pl')).toBe(rocketJobsAdapter);
    expect(adapterForHost('www.rocketjobs.pl')).toBe(rocketJobsAdapter);
    // Indeed's country boards are subdomains of one host, and the bare domain is
    // a board of its own.
    expect(adapterForHost('pl.indeed.com')).toBe(indeedAdapter);
    expect(adapterForHost('uk.indeed.com')).toBe(indeedAdapter);
    expect(adapterForHost('indeed.com')).toBe(indeedAdapter);
  });

  it('returns null for an unregistered host', () => {
    expect(adapterForHost('example.com')).toBeNull();
    // A lookalike host is not the board: the pattern is anchored at both ends.
    expect(adapterForHost('bulldogjob.pl.example.com')).toBeNull();
    expect(adapterForHost('notbulldogjob.pl')).toBeNull();
  });
});
