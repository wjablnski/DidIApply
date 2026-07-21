import { describe, expect, it } from 'vitest';

import { pracujPlAdapter } from './pracujpl';

function doc(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('pracujPlAdapter', () => {
  it('extracts title, company, description and salary from the expected markup', () => {
    const d = doc(`
      <h1 data-test="text-positionName">Frontend Developer</h1>
      <div data-test="text-employerName">Acme Sp. z o.o.</div>
      <div data-test="section-description">React and TypeScript across the product.</div>
      <div data-test="section-salary">15 000 – 18 000 zł</div>
    `);
    expect(pracujPlAdapter(d)).toEqual({
      title: 'Frontend Developer',
      company: 'Acme Sp. z o.o.',
      description: 'React and TypeScript across the product.',
      salary_min: 15000,
      salary_max: 18000,
      currency: 'PLN',
    });
  });

  it('returns only what it finds', () => {
    expect(pracujPlAdapter(doc('<h1>Tester</h1>'))).toEqual({ title: 'Tester' });
  });

  it('prefers the bare amount element over the section wrapping contract-type text', () => {
    // Live 2026 markup: the amount div and the "net (+ VAT) / hr. | B2B contract"
    // span share one salary section; "B2B" used to leak a bogus salary_min of 2.
    const d = doc(`
      <h1 data-test="text-positionName">Senior DevOps Engineer</h1>
      <div data-test="text-employerName">Acme</div>
      <div>
        <div data-test="text-earningAmount">140,00 – 180,00 zł</div>
        <span>net (+ VAT) / hr.<span data-test="text-contractTypeName"> | B2B contract</span></span>
      </div>
    `);
    expect(pracujPlAdapter(d)).toMatchObject({
      salary_min: 140,
      salary_max: 180,
      currency: 'PLN',
      contract_type: 'contract',
    });
  });

  it('composes the description from the live section list, headings included', () => {
    // Live pracuj.pl has no single description container — the posting body is
    // section-responsibilities / -requirements / -offered / -benefits /
    // -recruitment-stages (plus about-project and technologies).
    const d = doc(`
      <h1 data-test="text-positionName">DevOps</h1>
      <div data-test="text-employerName">Acme</div>
      <div data-test="section-responsibilities">
        <h2 data-test="section-responsibilities-header">Twoja odpowiedzialność</h2>
        <ul><li>utrzymanie klastrów,</li><li>automatyzacja CI/CD</li></ul>
      </div>
      <div data-test="section-requirements">
        <h2>Nasze wymagania</h2><ul><li>Kubernetes</li></ul>
      </div>
      <div data-test="section-offered"><h2>To oferujemy</h2><p>Prywatna opieka.</p></div>
      <div data-test="section-recruitment-stages"><h2>Proces rekrutacji</h2><p>2 etapy.</p></div>
    `);
    const description = pracujPlAdapter(d).description;
    expect(description).toContain('Twoja odpowiedzialność\nutrzymanie klastrów,');
    expect(description).toContain('Nasze wymagania\nKubernetes');
    expect(description).toContain('To oferujemy\nPrywatna opieka.');
    expect(description).toContain('Proces rekrutacji\n2 etapy.');
    // sections are separated so the panel keeps the structure readable
    expect(description).toContain('\n\nNasze wymagania');
  });

  it('maps Polish contract labels onto the enum', () => {
    const d = doc(`
      <h1 data-test="text-positionName">X</h1>
      <ul><li data-test="sections-benefit-contracts">umowa o pracę</li></ul>
    `);
    expect(pracujPlAdapter(d).contract_type).toBe('full_time');
  });

  it('reads seniority and work mode from the benefit list (live labels)', () => {
    const d = doc(`
      <h1 data-test="text-positionName">Senior DevOps Engineer</h1>
      <ul>
        <li data-test="sections-benefit-contracts"><svg></svg>B2B contract</li>
        <li data-test="sections-benefit-work-schedule"><svg></svg>full-time</li>
        <li data-test="sections-benefit-employment-type-name"><svg></svg>senior specialist (Senior)</li>
        <li data-test="sections-benefit-work-modes-home-office"><svg></svg>home office work</li>
      </ul>
    `);
    expect(pracujPlAdapter(d)).toMatchObject({
      contract_type: 'contract',
      seniority: 'senior',
      work_mode: 'remote',
    });
  });

  it('falls back to the work schedule for contract type when no contract item exists', () => {
    const d = doc(`
      <h1 data-test="text-positionName">X</h1>
      <ul><li data-test="sections-benefit-work-schedule">pełny etat</li></ul>
    `);
    expect(pracujPlAdapter(d).contract_type).toBe('full_time');
  });
});
