import { describe, expect, it } from 'vitest';

import nfjFixture from './adapters/__fixtures__/nofluffjobs.html?raw';
import tpFixture from './adapters/__fixtures__/theprotocol.html?raw';
import { extract, mergeDrafts, preferRenderedDescription, preferRenderedRange } from './extract';

function doc(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

function ldScript(json: unknown): string {
  return `<script type="application/ld+json">${JSON.stringify(json)}</script>`;
}

const POSTING = {
  '@type': 'JobPosting',
  title: 'Senior DevOps Engineer',
  hiringOrganization: { name: 'ITDS' },
  description: 'Kubernetes and cloud infrastructure.',
};

describe('mergeDrafts', () => {
  it('fills only gaps: null, undefined and blank strings', () => {
    const merged = mergeDrafts(
      { title: 'Kept', description: null, company: '   ' },
      { title: 'Ignored', description: 'Filled', company: 'Acme', salary_min: 100 },
    );
    expect(merged).toMatchObject({
      title: 'Kept',
      description: 'Filled',
      company: 'Acme',
      salary_min: 100,
    });
  });

  it('never writes a null fallback over an existing gap marker', () => {
    expect(mergeDrafts({ description: null }, { description: null }).description).toBeNull();
  });
});

describe('preferRenderedRange', () => {
  const pointValue = { salary_min: 150, salary_max: 150, currency: 'PLN' };
  const renderedRange = { salary_min: 20160, salary_max: 25200, currency: 'PLN' };

  it('lets a rendered range replace a JSON-LD figure that collapsed to one number', () => {
    expect(preferRenderedRange(pointValue, renderedRange)).toMatchObject(renderedRange);
  });

  it('carries min, max and currency together so the two sources are never interleaved', () => {
    const merged = preferRenderedRange(
      { salary_min: 340000, salary_max: 340000, currency: 'PLN' },
      { salary_min: 4700, salary_max: 6600, currency: 'EUR' },
    );
    expect(merged).toMatchObject({ salary_min: 4700, salary_max: 6600, currency: 'EUR' });
  });

  it('leaves a JSON-LD block that already carries a real range alone', () => {
    const jsonLdRange = { salary_min: 18000, salary_max: 24000, currency: 'PLN' };
    expect(preferRenderedRange(jsonLdRange, renderedRange)).toEqual(jsonLdRange);
  });

  it('does not fire when the adapter itself read a single figure', () => {
    expect(preferRenderedRange(pointValue, { salary_min: 999, salary_max: 999 })).toEqual(pointValue);
  });

  it('does nothing without an adapter, or when the adapter read no salary at all', () => {
    expect(preferRenderedRange(pointValue, null)).toEqual(pointValue);
    expect(preferRenderedRange(pointValue, { title: 'x' })).toEqual(pointValue);
  });

  it('leaves a draft with no salary to mergeDrafts, which fills it as an ordinary gap', () => {
    expect(preferRenderedRange({ title: 'x' }, renderedRange)).toEqual({ title: 'x' });
  });
});

describe('preferRenderedDescription', () => {
  const fragment = 'We build payment rails.';
  const whole = 'About us\nWe build payment rails.\n\nRequirements\nGo, Postgres.';

  it('replaces a Tier-1 description the rendered page merely repeats a part of', () => {
    const merged = preferRenderedDescription({ description: fragment }, { description: whole });
    expect(merged.description).toBe(whole);
  });

  it('ignores whitespace, the only thing the two serialisations disagree about', () => {
    // stripHtml turns every tag into a space; blockText breaks on block tags only,
    // so `<b>Tech stack:</b>Kubernetes` reads differently from each source.
    const merged = preferRenderedDescription(
      { description: 'Tech stack: Kubernetes, Java' },
      { description: 'Requirements\nTech stack:Kubernetes, Java\nApply now' },
    );
    expect(merged.description).toBe('Requirements\nTech stack:Kubernetes, Java\nApply now');
  });

  it('replaces a description that is nothing but the posting title', () => {
    const merged = preferRenderedDescription(
      { title: 'C# Engineer / DevOps', description: 'C# Engineer / DevOps' },
      { description: 'Your responsibilities\nKeep the cluster alive.' },
    );
    expect(merged.description).toBe('Your responsibilities\nKeep the cluster alive.');
  });

  it('keeps Tier 1 when the two texts genuinely differ, since neither is provably fuller', () => {
    const tier1 = { description: 'The employer says one thing.' };
    const merged = preferRenderedDescription(tier1, { description: 'The page says another.' });
    expect(merged.description).toBe('The employer says one thing.');
  });

  it('does nothing without an adapter, or when either side read no description', () => {
    const tier1 = { description: fragment };
    expect(preferRenderedDescription(tier1, null)).toEqual(tier1);
    expect(preferRenderedDescription(tier1, { title: 'x' })).toEqual(tier1);
    expect(preferRenderedDescription(tier1, { description: '   ' })).toEqual(tier1);
    // No Tier-1 description at all is an ordinary gap, already filled by mergeDrafts.
    expect(preferRenderedDescription({ title: 'x' }, { description: whole })).toEqual({ title: 'x' });
  });
});

describe('extract — nofluffjobs.com', () => {
  const url = 'https://nofluffjobs.com/job/xslt-net-developer';

  it('keeps the salary the page renders over the JSON-LD hourly figure', () => {
    // The block says 150 PLN / Hour for a posting headlined 20 160 – 25 200 PLN
    // monthly. Merged field-by-field, "150" would reach the card.
    const result = extract(doc(nfjFixture), url);
    expect(result?.extractor).toBe('json-ld');
    expect(result?.draft.salary_min).toBe(20160);
    expect(result?.draft.salary_max).toBe(25200);
  });

  it('still lets Tier 1 own identity and dates, with the adapter filling its gaps', () => {
    const result = extract(doc(nfjFixture), url);
    expect(result?.draft.title).toBe('XSLT/.NET Developer (he/she)');
    expect(result?.draft.company).toBe('ASTEK Polska');
    expect(result?.draft.postedAt).toBe('2026-07-10T00:00:00.000Z');
    // extractFromJsonLd does not read experienceRequirements — the DOM supplies it.
    expect(result?.draft.seniority).toBe('senior');
  });

  it('saves the whole posting, not the one section JSON-LD calls the description', () => {
    const description = extract(doc(nfjFixture), url)?.draft.description ?? '';

    // The JSON-LD block carries the "Offer description" section verbatim and
    // nothing else, so field-by-field merging saved a job missing everything a
    // reader needs. All three sections must survive.
    expect(description).toContain('W Inżynieryjnym Centrum Kompetencji');
    expect(description).toContain('masz silne, praktyczne doświadczenie w pracy z XSLT');
    expect(description).toContain('realizacja migracji z XSLT do .NET');
  });

  it('vetoes a JSON-LD block left behind by an SPA navigation, which has no url to check', () => {
    const stale = `<script type="application/ld+json">${JSON.stringify({
      '@type': 'JobPosting',
      title: 'A Previously Opened Posting',
      hiringOrganization: { name: 'StaleCorp' },
    })}</script>`;
    const result = extract(doc(stale + nfjFixture), url);
    expect(result?.draft.title).toBe('XSLT/.NET Developer (he/she)');
    expect(result?.draft.company).toBe('ASTEK Polska');
  });
});

describe('extract — theprotocol.it', () => {
  const url =
    'https://theprotocol.it/szczegoly/praca/kotlin-developer-regular-ai-forecast-warszawa,oferta,01000000-7356-139f-6ce2-08dee7fa7a60';

  it('builds the whole draft from the adapter on a board that ships no JobPosting JSON-LD', () => {
    // Every other board in the registry publishes a JobPosting block and the
    // adapter patches its gaps. Here the only ld+json is a BreadcrumbList, so
    // Tier 1 yields nothing and Tier 2 is the entire draft — including the two
    // fields the schema will not accept a draft without.
    const result = extract(doc(tpFixture), url);

    expect(result?.extractor).toBe('adapter');
    expect(result?.draft).toMatchObject({
      title: 'Kotlin Developer (Regular) — AI Forecast',
      company: 'AIFORECAST SPÓŁKA Z OGRANICZONĄ ODPOWIEDZIALNOŚCIĄ',
      salary_min: 13000,
      salary_max: 15000,
      currency: 'PLN',
      url,
    });
    expect(result?.draft.description).toContain('Praktyczna znajomość Ktor.');
  });

  it('supplies postedAt from Tier 2, which no other adapter does', () => {
    // The page prints "22 lipca 2026" as prose; the SSR payload states the
    // instant. Without it the Ghostbuster age heuristic has nothing to score.
    expect(extract(doc(tpFixture), url)?.draft.postedAt).toBe('2026-07-22T14:06:48.163Z');
  });

  it('ignores a BreadcrumbList, which is the only structured data on the page', () => {
    const breadcrumbs = ldScript({
      '@type': 'BreadcrumbList',
      itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Praca' }],
    });
    const result = extract(doc(breadcrumbs + tpFixture), url);

    expect(result?.extractor).toBe('adapter');
    expect(result?.draft.title).toBe('Kotlin Developer (Regular) — AI Forecast');
  });
});

describe('extract — stale JSON-LD after SPA navigation', () => {
  // justjoin.it swaps the rendered posting client-side but leaves the original
  // ld+json in the DOM, so Tier 1 kept returning the first posting ever loaded
  // while sourceUrl pointed at the one the user actually opened. Live justjoin.it
  // JSON-LD carries NO `url` (verified 2026-07-21), so the DOM-title veto is the
  // guard that matters in production.
  const staleWithUrl = {
    '@type': 'JobPosting',
    title: 'FIRST Offer Loaded',
    hiringOrganization: { name: 'StaleCorp' },
    url: 'https://justjoin.it/job-offer/first-offer',
  };
  // Live justjoin.it markup shape: bare h1 + `?companies=` filter link.
  const freshDom = `
    <h1>Second Offer Opened</h1>
    <a href="/job-offers/all-locations?companies=FreshCorp"><h2>FreshCorp</h2></a>
  `;

  it('ignores a block whose url points at a different posting', () => {
    const result = extract(
      doc(ldScript(staleWithUrl) + freshDom),
      'https://justjoin.it/job-offer/second-offer',
    );
    expect(result?.draft.title).toBe('Second Offer Opened');
    expect(result?.draft.company).toBe('FreshCorp');
    expect(result?.extractor).toBe('adapter');
  });

  it('ignores a stale block with no url when the DOM disagrees', () => {
    // JSON.stringify drops undefined keys, so this emits a block with no `url`.
    const result = extract(
      doc(ldScript({ ...staleWithUrl, url: undefined }) + freshDom),
      'https://justjoin.it/job-offer/second-offer',
    );
    expect(result?.draft.title).toBe('Second Offer Opened');
    expect(result?.draft.company).toBe('FreshCorp');
  });

  it('still trusts JSON-LD whose url matches the open posting', () => {
    const result = extract(
      doc(ldScript(staleWithUrl)),
      'https://justjoin.it/job-offer/first-offer?utm_source=x',
    );
    expect(result?.extractor).toBe('json-ld');
    expect(result?.draft.title).toBe('FIRST Offer Loaded');
  });

  it('skips per node: a fresh block appended after the stale one still wins', () => {
    const fresh = {
      '@type': 'JobPosting',
      title: 'Second Offer Opened',
      hiringOrganization: { name: 'FreshCorp' },
      description: 'Full structured description.',
    };
    const result = extract(
      doc(ldScript({ ...staleWithUrl, url: undefined }) + ldScript(fresh) + freshDom),
      'https://justjoin.it/job-offer/second-offer',
    );
    expect(result?.extractor).toBe('json-ld');
    expect(result?.draft.title).toBe('Second Offer Opened');
    expect(result?.draft.description).toBe('Full structured description.');
  });

  it('keeps JSON-LD when the DOM title differs only in case/whitespace', () => {
    const html =
      ldScript({ ...staleWithUrl, url: undefined, title: 'Second  Offer opened' }) + freshDom;
    const result = extract(doc(html), 'https://justjoin.it/job-offer/second-offer');
    expect(result?.extractor).toBe('json-ld');
  });

  it('does not let an incomplete adapter reading (no company) veto JSON-LD', () => {
    const html = ldScript({ ...staleWithUrl, url: undefined }) + '<h1>Second Offer Opened</h1>';
    const result = extract(doc(html), 'https://justjoin.it/job-offer/second-offer');
    expect(result?.extractor).toBe('json-ld');
    expect(result?.draft.title).toBe('FIRST Offer Loaded');
  });
});

describe('extract', () => {
  it('prefers JSON-LD (Tier 1) and reports the extractor + completeness', () => {
    const result = extract(doc(ldScript(POSTING)), 'https://justjoin.it/job/1');
    expect(result?.extractor).toBe('json-ld');
    expect(result?.draft.title).toBe('Senior DevOps Engineer');
    expect(result?.draft.company).toBe('ITDS');
    expect(result?.completeness).toBeGreaterThan(0);
  });

  it('fills a JSON-LD gap from the site adapter (pracuj.pl ships no description)', () => {
    const html = `
      ${ldScript({
        '@type': 'JobPosting',
        title: 'Backend Developer',
        hiringOrganization: { name: 'Acme' },
      })}
      <div data-test="section-description">Pełny opis stanowiska.</div>
    `;
    const result = extract(doc(html), 'https://www.pracuj.pl/praca/backend,oferta,1');
    expect(result?.extractor).toBe('json-ld'); // Tier 1 still owns the identity
    expect(result?.draft.description).toBe('Pełny opis stanowiska.');
  });

  it('does not let the adapter override a field JSON-LD already provided', () => {
    const html = `
      ${ldScript(POSTING)}
      <div data-test="section-description">Adapter description.</div>
    `;
    const result = extract(doc(html), 'https://www.pracuj.pl/praca/x,oferta,1');
    expect(result?.draft.description).toBe('Kubernetes and cloud infrastructure.');
  });

  it('falls back to the source url when JSON-LD omits url', () => {
    const result = extract(doc(ldScript(POSTING)), 'https://justjoin.it/job/xyz');
    expect(result?.draft.url).toBe('https://justjoin.it/job/xyz');
  });

  it('uses a Tier 2 adapter when JSON-LD is absent on a known board', () => {
    const html = `
      <h1 data-testid="job-title">DevOps Engineer</h1>
      <div data-testid="company-name">ITDS</div>
    `;
    const result = extract(doc(html), 'https://justjoin.it/job/1');
    expect(result?.extractor).toBe('adapter');
    expect(result?.draft.company).toBe('ITDS');
  });

  it('falls through to the adapter when JSON-LD lacks a company', () => {
    const partial = ldScript({ '@type': 'JobPosting', title: 'x' });
    const html = `${partial}
      <h1 data-testid="job-title">Real Title</h1>
      <div data-testid="company-name">Real Co</div>`;
    const result = extract(doc(html), 'https://justjoin.it/job/1');
    expect(result?.extractor).toBe('adapter');
    expect(result?.draft.title).toBe('Real Title');
  });

  it('returns null when neither tier yields title + company', () => {
    expect(extract(doc('<h1>nothing structured</h1>'), 'https://unknown.example/job')).toBeNull();
    // Known board but adapter finds no company:
    expect(extract(doc('<h1 data-testid="job-title">Only title</h1>'), 'https://justjoin.it/x')).toBeNull();
  });
});
