import { describe, expect, it } from 'vitest';

import { extract, mergeDrafts } from './extract';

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
