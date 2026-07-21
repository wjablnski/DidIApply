import { describe, expect, it } from 'vitest';

import { currentJobId, linkedInAdapter } from './linkedin';

function docFrom(html: string): Document {
  return new DOMParser().parseFromString(`<html><body>${html}</body></html>`, 'text/html');
}

/**
 * Mirrors the live `/jobs/search-results/` markup: a results list where every
 * card carries the same shape as the open posting, and class names are hashed
 * (so nothing here may be selected by class).
 */
const SEARCH_RESULTS = `
  <ul>
    <li>
      <a class="_468e87eb _4ab2cd91" href="https://www.linkedin.com/jobs/view/1111111111/?trackingId=aaa">Junior Fullstack Developer</a>
      <a class="_6dea961e _25a6f59b" href="https://www.linkedin.com/company/othercorp/life/">OtherCorp</a>
    </li>
    <li>
      <a class="_468e87eb _4ab2cd91" href="https://www.linkedin.com/jobs/view/4441912150/?trackingId=V1Qg&amp;alternateChannel=search">Software Engineer (AI Training)</a>
      <a class="_6dea961e _25a6f59b _0fecaa23" href="https://www.linkedin.com/company/alignerr/life/">Alignerr</a>
    </li>
  </ul>
`;

const SEARCH_URL =
  'https://www.linkedin.com/jobs/search-results/?currentJobId=4441912150&keywords=Junior%20Fullstack%20Developer';

describe('currentJobId', () => {
  it('reads the open posting id from the search URL', () => {
    expect(currentJobId(SEARCH_URL)).toBe('4441912150');
  });

  it('is null when absent or the url is unparseable', () => {
    expect(currentJobId('https://www.linkedin.com/jobs/view/123/')).toBeNull();
    expect(currentJobId('not a url')).toBeNull();
  });
});

describe('linkedInAdapter', () => {
  it('resolves the posting open in the pane, not the first card in the list', () => {
    const draft = linkedInAdapter(docFrom(SEARCH_RESULTS), SEARCH_URL);
    expect(draft.title).toBe('Software Engineer (AI Training)');
    expect(draft.company).toBe('Alignerr');
  });

  it('reads work mode, contract and level from the open card only', () => {
    // The open card carries its own "(Zdalna)"-style metadata and pills; the
    // sibling "Junior …" card must not answer for it.
    const doc = docFrom(`
      <ul>
        <li>
          <a href="https://www.linkedin.com/jobs/view/1111111111/">Junior Fullstack Developer</a>
          <a href="https://www.linkedin.com/company/othercorp/">OtherCorp</a>
          <span>Kraków (Stacjonarna) · 2 dni temu</span>
        </li>
        <li>
          <a href="https://www.linkedin.com/jobs/view/4441912150/">Software Engineer (AI Training)</a>
          <a href="https://www.linkedin.com/company/alignerr/">Alignerr</a>
          <span>Warszawa (Zdalna) · Pełny etat · Mid-Senior level · 4 miesiące temu</span>
        </li>
      </ul>
    `);
    const draft = linkedInAdapter(doc, SEARCH_URL);
    expect(draft).toMatchObject({
      title: 'Software Engineer (AI Training)',
      work_mode: 'remote',
      contract_type: 'full_time',
      seniority: 'senior',
    });
  });

  it('derives seniority from the posting title itself when no pill exists', () => {
    const doc = docFrom(`
      <a href="https://www.linkedin.com/jobs/view/4441912150/">Senior DevOps Engineer</a>
      <a href="https://www.linkedin.com/company/acme/">Acme</a>
    `);
    expect(linkedInAdapter(doc, SEARCH_URL).seniority).toBe('senior');
  });

  it('falls back to the first job link when no currentJobId is present', () => {
    const draft = linkedInAdapter(docFrom(SEARCH_RESULTS), 'https://www.linkedin.com/jobs/');
    expect(draft.title).toBe('Junior Fullstack Developer');
    expect(draft.company).toBe('OtherCorp');
  });

  it('still reads the legacy top-card markup', () => {
    const doc = docFrom(`
      <h1 class="job-details-jobs-unified-top-card__job-title">Backend Developer</h1>
      <a href="https://www.linkedin.com/company/acme/">Acme</a>
      <div class="jobs-description__content">Job description here.</div>
    `);
    expect(linkedInAdapter(doc, 'https://www.linkedin.com/jobs/view/9/')).toMatchObject({
      title: 'Backend Developer',
      company: 'Acme',
      description: 'Job description here.',
    });
  });

  it('parses a disclosed salary range', () => {
    const doc = docFrom(`
      <h1>Dev</h1>
      <a href="https://www.linkedin.com/company/acme/">Acme</a>
      <div class="compensation__salary">15 000 - 20 000 PLN</div>
    `);
    const draft = linkedInAdapter(doc, 'https://www.linkedin.com/jobs/view/9/');
    expect(draft.salary_min).toBe(15000);
    expect(draft.salary_max).toBe(20000);
    expect(draft.currency).toBe('PLN');
  });

  it('reads the description via its data-testid hook, keeping block structure', () => {
    // Shape taken from live markup: hashed classes, nested <p>/<ul>/<li>.
    const doc = docFrom(`
      <a href="https://www.linkedin.com/jobs/view/4441912150/">Inżynier AI</a>
      <a href="https://www.linkedin.com/company/stanmontage/">StanMontage</a>
      <span class="_06584875 _2c8dcc4f" data-testid="expandable-text-box">Twój zakres obowiązków<ul class="ddef26de"><li>projektowanie rozwiązań AI,</li><li>automatyzacja procesów,</li></ul><p>Wymagania</p></span>
    `);
    const draft = linkedInAdapter(doc, SEARCH_URL);
    // Without block awareness this would read "obowiązkówprojektowanie".
    expect(draft.description).toContain('Twój zakres obowiązków\nprojektowanie rozwiązań AI,');
    expect(draft.description).toContain('automatyzacja procesów,');
    expect(draft.description).not.toMatch(/obowiązkówprojektowanie/);
  });

  it('returns an empty draft when nothing matches', () => {
    expect(linkedInAdapter(docFrom('<div>nothing here</div>'), SEARCH_URL)).toEqual({});
  });
});
