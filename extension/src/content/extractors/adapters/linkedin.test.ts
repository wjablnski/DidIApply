import { describe, expect, it } from 'vitest';

import { linkedInAdapter } from './linkedin';

function docFrom(html: string): Document {
  return new DOMParser().parseFromString(`<html><body>${html}</body></html>`, 'text/html');
}

describe('linkedInAdapter', () => {
  it('reads the unified top card (job view page)', () => {
    const doc = docFrom(`
      <h1 class="job-details-jobs-unified-top-card__job-title">Senior Platform Engineer</h1>
      <div class="job-details-jobs-unified-top-card__company-name">Acme Sp. z o.o.</div>
      <div class="jobs-description__content">We are hiring a platform engineer.</div>
    `);
    expect(linkedInAdapter(doc)).toMatchObject({
      title: 'Senior Platform Engineer',
      company: 'Acme Sp. z o.o.',
      description: 'We are hiring a platform engineer.',
    });
  });

  it('falls back to the public top-card markup', () => {
    const doc = docFrom(`
      <h1 class="top-card-layout__title">Backend Developer</h1>
      <a class="topcard__org-name-link" href="/company/acme">Acme</a>
      <div class="description__text">Job description here.</div>
    `);
    expect(linkedInAdapter(doc)).toMatchObject({
      title: 'Backend Developer',
      company: 'Acme',
      description: 'Job description here.',
    });
  });

  it('parses a disclosed salary range', () => {
    const doc = docFrom(`
      <h1 class="top-card-layout__title">Dev</h1>
      <div class="compensation__salary">15 000 - 20 000 PLN</div>
    `);
    const draft = linkedInAdapter(doc);
    expect(draft.salary_min).toBe(15000);
    expect(draft.salary_max).toBe(20000);
    expect(draft.currency).toBe('PLN');
  });

  it('returns an empty draft when nothing matches', () => {
    expect(linkedInAdapter(docFrom('<div>nothing here</div>'))).toEqual({});
  });
});
