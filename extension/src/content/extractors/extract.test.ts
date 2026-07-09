import { describe, expect, it } from 'vitest';

import { extract } from './extract';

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

describe('extract', () => {
  it('prefers JSON-LD (Tier 1) and reports the extractor + completeness', () => {
    const result = extract(doc(ldScript(POSTING)), 'https://justjoin.it/job/1');
    expect(result?.extractor).toBe('json-ld');
    expect(result?.draft.title).toBe('Senior DevOps Engineer');
    expect(result?.draft.company).toBe('ITDS');
    expect(result?.completeness).toBeGreaterThan(0);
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
