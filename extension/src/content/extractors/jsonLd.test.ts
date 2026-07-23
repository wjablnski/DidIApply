import { describe, expect, it } from 'vitest';

import {
  contradictsRenderedTitle,
  describesOtherPosting,
  extractFromJsonLd,
  findJobPosting,
  parseSalary,
  toIsoDateTime,
} from './jsonLd';

function docWithLd(json: unknown): Document {
  const script = `<script type="application/ld+json">${JSON.stringify(json)}</script>`;
  return new DOMParser().parseFromString(`<html><head>${script}</head><body></body></html>`, 'text/html');
}

const POSTING = {
  '@context': 'https://schema.org',
  '@type': 'JobPosting',
  title: 'Senior DevOps Engineer',
  hiringOrganization: { '@type': 'Organization', name: 'ITDS' },
  baseSalary: {
    '@type': 'MonetaryAmount',
    currency: 'PLN',
    value: { '@type': 'QuantitativeValue', minValue: 20000, maxValue: 25000 },
  },
  employmentType: 'FULL_TIME',
  jobLocationType: 'TELECOMMUTE',
  description: '<p>Build <b>pipelines</b></p>',
  datePosted: '2026-06-01',
  validThrough: '2026-08-01',
  url: 'https://justjoin.it/job/1',
};

describe('findJobPosting', () => {
  it('finds a direct node, inside an array, and inside @graph', () => {
    expect(findJobPosting(POSTING)).toBe(POSTING);
    expect(findJobPosting([{ '@type': 'WebSite' }, POSTING])).toBe(POSTING);
    expect(findJobPosting({ '@graph': [POSTING] })).toBe(POSTING);
  });
  it('matches when @type is an array', () => {
    const node = { '@type': ['JobPosting', 'Thing'], title: 't' };
    expect(findJobPosting(node)).toBe(node);
  });
  it('returns null when there is no JobPosting', () => {
    expect(findJobPosting({ '@type': 'WebPage' })).toBeNull();
    expect(findJobPosting(null)).toBeNull();
  });
});

describe('toIsoDateTime', () => {
  it('normalizes a date and a datetime', () => {
    expect(toIsoDateTime('2026-06-01')).toBe(new Date('2026-06-01').toISOString());
    expect(toIsoDateTime('2026-06-01T09:30:00.000Z')).toBe('2026-06-01T09:30:00.000Z');
  });
  it('returns null for invalid / non-string values', () => {
    expect(toIsoDateTime('not-a-date')).toBeNull();
    expect(toIsoDateTime(123)).toBeNull();
    expect(toIsoDateTime('')).toBeNull();
  });
});

describe('parseSalary', () => {
  it('reads min/max/currency from a QuantitativeValue', () => {
    expect(parseSalary(POSTING.baseSalary)).toEqual({ salary_min: 20000, salary_max: 25000, currency: 'PLN' });
  });
  it('reads a single value and string numbers', () => {
    expect(parseSalary({ currency: 'USD', value: { value: '1,000' } })).toEqual({
      salary_min: 1000,
      salary_max: 1000,
      currency: 'USD',
    });
    expect(parseSalary({ currency: 'EUR', value: 90000 })).toEqual({
      salary_min: 90000,
      salary_max: 90000,
      currency: 'EUR',
    });
  });
  it('returns empty for a non-object', () => {
    expect(parseSalary(null)).toEqual({ salary_min: null, salary_max: null, currency: null });
  });
  it('ignores a non-3-letter currency', () => {
    expect(parseSalary({ currency: 'zloty', value: 10 }).currency).toBeNull();
  });
});

describe('extractFromJsonLd', () => {
  it('maps a full JobPosting', () => {
    const draft = extractFromJsonLd(docWithLd(POSTING));
    expect(draft).toMatchObject({
      title: 'Senior DevOps Engineer',
      company: 'ITDS',
      salary_min: 20000,
      salary_max: 25000,
      currency: 'PLN',
      work_mode: 'remote',
      contract_type: 'full_time',
      description: 'Build pipelines',
      url: 'https://justjoin.it/job/1',
    });
    expect(draft?.postedAt).toBe(new Date('2026-06-01').toISOString());
    expect(draft?.validThrough).toBe(new Date('2026-08-01').toISOString());
  });

  it('accepts a string hiringOrganization and an employmentType array', () => {
    const draft = extractFromJsonLd(
      docWithLd({ ...POSTING, hiringOrganization: 'ITDS', employmentType: ['CONTRACTOR'] }),
    );
    expect(draft?.company).toBe('ITDS');
    expect(draft?.contract_type).toBe('contract');
  });

  it('leaves work_mode/contract_type null when not telecommute / not mappable', () => {
    const draft = extractFromJsonLd(
      docWithLd({ ...POSTING, jobLocationType: 'ONSITE', employmentType: 'VOLUNTEER' }),
    );
    expect(draft?.work_mode).toBeNull();
    expect(draft?.contract_type).toBeNull();
  });

  it('skips scripts with invalid JSON and falls through to null when no posting exists', () => {
    const bad = new DOMParser().parseFromString(
      '<script type="application/ld+json">{not json}</script>',
      'text/html',
    );
    expect(extractFromJsonLd(bad)).toBeNull();
    expect(extractFromJsonLd(docWithLd({ '@type': 'WebPage' }))).toBeNull();
  });

  it('skips a JobPosting node missing title or company', () => {
    expect(extractFromJsonLd(docWithLd({ '@type': 'JobPosting', title: 'x' }))).toBeNull();
  });

  it('skips a node whose title contradicts the rendered title', () => {
    expect(
      extractFromJsonLd(docWithLd(POSTING), undefined, 'Different Rendered Job'),
    ).toBeNull();
    expect(
      extractFromJsonLd(docWithLd(POSTING), undefined, ' senior  devops ENGINEER '),
    ).not.toBeNull();
  });

  it('decodes the HTML entities boards escape into JSON-LD strings', () => {
    const draft = extractFromJsonLd(
      docWithLd({
        ...POSTING,
        title: 'Head of Brand &amp; Content',
        hiringOrganization: { '@type': 'Organization', name: 'Smith &amp; Sons' },
        description: '<p>R&amp;D&nbsp;team</p>',
      }),
    );

    expect(draft?.title).toBe('Head of Brand & Content');
    expect(draft?.company).toBe('Smith & Sons');
    expect(draft?.description).toBe('R&D team');
  });

  it('keeps a fresh block whose title is escaped but the rendered one is not', () => {
    // RocketJobs writes `"title": "Head of Brand &amp; Content"` for a page whose
    // h1 reads "Head of Brand & Content". Compared raw the two disagree, so the
    // stale-block veto discarded a perfectly fresh posting — its dates, its
    // salary and all — for every job whose title contains an ampersand.
    const draft = extractFromJsonLd(
      docWithLd({ ...POSTING, title: 'Head of Brand &amp; Content' }),
      undefined,
      'Head of Brand & Content',
    );

    expect(draft?.title).toBe('Head of Brand & Content');
    expect(draft?.salary_min).toBe(20000);
  });

  it('decodes an escaped entity once, not twice', () => {
    // `&amp;lt;` is the text "&lt;", not a less-than sign — so `&amp;` has to be
    // the last substitution, or the two passes compound.
    const draft = extractFromJsonLd(docWithLd({ ...POSTING, title: 'A &amp;lt; B' }));

    expect(draft?.title).toBe('A &lt; B');
  });
});

describe('describesOtherPosting', () => {
  const page = 'https://justjoin.it/job-offer/second-offer';
  it('flags a same-host url with a different path (trailing slash/case ignored)', () => {
    expect(describesOtherPosting('https://justjoin.it/job-offer/first-offer', page)).toBe(true);
    expect(describesOtherPosting('https://justjoin.it/Job-Offer/Second-Offer/', page)).toBe(false);
  });
  it('never judges across hosts, missing urls or unparsable urls', () => {
    expect(describesOtherPosting('https://www.justjoin.it/other-path', page)).toBe(false);
    expect(describesOtherPosting(undefined, page)).toBe(false);
    expect(describesOtherPosting('   ', page)).toBe(false);
    expect(describesOtherPosting('not a url', page)).toBe(false);
  });
});

describe('contradictsRenderedTitle', () => {
  it('is inert without a rendered title and whitespace/case-insensitive with one', () => {
    expect(contradictsRenderedTitle('Any Job', undefined)).toBe(false);
    expect(contradictsRenderedTitle('Any Job', null)).toBe(false);
    expect(contradictsRenderedTitle('Any  Job', ' any job ')).toBe(false);
    expect(contradictsRenderedTitle('Any Job', 'Other Job')).toBe(true);
  });
});
