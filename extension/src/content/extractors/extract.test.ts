import { describe, expect, it } from 'vitest';

import bdFixture from './adapters/__fixtures__/bulldogjob.html?raw';
import indeedFixture from './adapters/__fixtures__/indeed.html?raw';
import nfjFixture from './adapters/__fixtures__/nofluffjobs.html?raw';
import rjFixture from './adapters/__fixtures__/rocketjobs.html?raw';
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

  it('replaces a range the board blended from two contract blocks', () => {
    // Bulldogjob: the page renders 13 000 - 22 000 / month (employment) and
    // 135 - 165 / hour (B2B); its own baseSalary is 13 000 - 26 400 / month —
    // one endpoint from each block, 165 x 160 h. Sharing exactly one endpoint
    // with the rendered range is the fingerprint.
    const rendered = { salary_min: 13000, salary_max: 22000, currency: 'PLN' };
    expect(preferRenderedRange({ salary_min: 13000, salary_max: 26400, currency: 'PLN' }, rendered)).toMatchObject(
      rendered,
    );
    // The mirror case — a shared maximum, a minimum from elsewhere.
    expect(preferRenderedRange({ salary_min: 9000, salary_max: 22000, currency: 'PLN' }, rendered)).toMatchObject(
      rendered,
    );
  });

  it('keeps Tier 1 when the two ranges agree on neither end — a disagreement, not a blend', () => {
    // Nothing here proves which source is right, so the documented default
    // stands: JSON-LD keeps the field.
    const flatlyDifferent = { salary_min: 5000, salary_max: 9000, currency: 'PLN' };
    expect(preferRenderedRange(flatlyDifferent, renderedRange)).toEqual(flatlyDifferent);
  });

  it('keeps Tier 1 when the two ranges are the same range', () => {
    const same = { salary_min: 20160, salary_max: 25200, currency: 'PLN' };
    expect(preferRenderedRange(same, renderedRange)).toEqual(same);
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

describe('extract — indeed.com', () => {
  const url = 'https://pl.indeed.com/viewjob?jk=69d16671e2106a56';

  it('takes identity, dates and salary from Tier 1, which this posting states in full', () => {
    const result = extract(doc(indeedFixture), url);

    expect(result?.extractor).toBe('json-ld');
    expect(result?.draft).toMatchObject({
      title: 'Programista Presta Shop',
      company: 'Rise360',
      salary_min: 7500,
      salary_max: 12000,
      currency: 'PLN',
      work_mode: 'remote',
      postedAt: '2026-02-27T01:45:10.156Z',
    });
  });

  it('falls back to the source url, which Indeed’s JSON-LD never carries', () => {
    // No `url` in the block is why §3.1's rendered-title veto is the only stale-
    // block guard on this board — and why the `/jobs?vjk=` side pane is out of
    // scope rather than shipped unverified.
    expect(extract(doc(indeedFixture), url)?.draft.url).toBe(url);
  });

  it('vetoes a block left behind by a client-side navigation', () => {
    const stale = ldScript({
      '@type': 'JobPosting',
      title: 'Java Developer',
      hiringOrganization: { name: 'Innej Firmy' },
      datePosted: '2026-01-01',
    });
    const result = extract(doc(stale + indeedFixture), url);

    // The stale block is skipped per node, so the page's own block still wins.
    expect(result?.draft.title).toBe('Programista Presta Shop');
    expect(result?.draft.company).toBe('Rise360');
  });

  it('reads nothing off a search page, where the adapter refuses the route', () => {
    // A real search page carries no JobPosting block, so with the adapter
    // declining the route both tiers come back empty and nothing is captured.
    const searchPage = doc('<h1>programista - oferty pracy</h1>');
    expect(extract(searchPage, 'https://pl.indeed.com/jobs?q=programista')).toBeNull();
  });
});

describe('extract — bulldogjob.pl', () => {
  const url =
    'https://bulldogjob.pl/companies/jobs/247292-senior-backend-engineer-java-kotlin-spring-boot-aws-katowice-reply-polska';

  it('saves the range the page shows, not the one the board blended', () => {
    // Tier 1 is otherwise good here and wins field by field — title, company,
    // description and both dates come from it. Only the salary is overruled:
    // 13 000 - 26 400 is the employment minimum with the B2B maximum converted
    // from an hourly rate, a range that appears on the posting nowhere.
    const result = extract(doc(bdFixture), url);

    expect(result?.extractor).toBe('json-ld');
    expect(result?.draft).toMatchObject({
      title: 'Senior Backend Engineer (Java, Kotlin, Spring Boot, AWS)',
      company: 'Reply Polska',
      salary_min: 13000,
      salary_max: 22000,
      currency: 'PLN',
      seniority: 'senior',
      work_mode: 'hybrid',
    });
  });

  it('keeps the JSON-LD description, which this board publishes in full', () => {
    // Unlike NoFluffJobs, Tier 1 here concatenates every section of the posting,
    // so §6.4's exception has nothing to correct and must stay quiet.
    const description = extract(doc(bdFixture), url)?.draft.description ?? '';

    expect(description).toContain('What you will do');
    expect(description).toContain('6+ years of professional experience');
    expect(description).toContain('Motivizer Benefits Platform');
  });

  it('falls back to the adapter when the JSON-LD block is left over from another posting', () => {
    // The board renders no data-test hooks, so the h1 is the only thing arming
    // the §3.1 veto — and after a client-side navigation it is the only fresh
    // source on the page.
    const stale = ldScript({
      '@type': 'JobPosting',
      title: 'Frontend Developer',
      hiringOrganization: { '@type': 'Organization', name: 'Someone Else' },
      baseSalary: { '@type': 'MonetaryAmount', currency: 'PLN', value: { minValue: 8000, maxValue: 9000 } },
    });
    const result = extract(doc(stale + bdFixture), url);

    expect(result?.extractor).toBe('json-ld');
    expect(result?.draft.title).toBe('Senior Backend Engineer (Java, Kotlin, Spring Boot, AWS)');
    expect(result?.draft.salary_min).toBe(13000);
  });
});

describe('extract — rocketjobs.pl', () => {
  const url =
    'https://rocketjobs.pl/oferta-pracy/blockwise-head-of-brand-content-warszawa-marketing-marketing';

  it('takes the employment facts off the card the block does not state', () => {
    // Tier 1 is good here — title, company, description, salary and both dates
    // come from it — but it calls every B2B posting `employmentType: "OTHER"`,
    // which maps to nothing. The card says "Kontrakt B2B" and "B2B" plainly.
    const result = extract(doc(rjFixture), url);

    expect(result?.extractor).toBe('json-ld');
    expect(result?.draft).toMatchObject({
      title: 'Head of Brand & Content',
      company: 'Blockwise',
      salary_min: 16000,
      salary_max: 22000,
      currency: 'PLN',
      contract_type: 'contract',
      seniority: 'senior',
      work_mode: 'hybrid',
      postedAt: '2026-07-23T13:00:23.717Z',
    });
  });

  it('does not mistake an escaped title for a stale block', () => {
    // The board writes `"title": "Head of Brand &amp; Content"` against an h1
    // that reads "Head of Brand & Content". The §3.1 veto compared the two raw
    // and threw the whole block away — dates, salary and all — so the posting
    // fell back to the adapter, which reads no dates at all.
    const result = extract(doc(rjFixture), url);

    expect(result?.extractor).toBe('json-ld');
    expect(result?.draft.postedAt).not.toBeNull();
    expect(result?.draft.validThrough).not.toBeNull();
  });

  it('falls back to the adapter when the block belongs to another posting', () => {
    // This board's JSON-LD carries no `url` and no `@id`, exactly like
    // justjoin.it's, so the rendered title is the only stale-block guard there is.
    const stale = ldScript({
      '@type': 'JobPosting',
      title: 'Kierownik Sklepu',
      hiringOrganization: { '@type': 'Organization', name: 'Someone Else' },
      baseSalary: { '@type': 'MonetaryAmount', currency: 'PLN', value: { minValue: 5000, maxValue: 6000 } },
    });
    const result = extract(doc(stale + rjFixture), url);

    expect(result?.draft.title).toBe('Head of Brand & Content');
    expect(result?.draft.salary_min).toBe(16000);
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
