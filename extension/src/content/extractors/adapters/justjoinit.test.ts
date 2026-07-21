import { describe, expect, it } from 'vitest';

import { justJoinItAdapter } from './justjoinit';

function doc(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('justJoinItAdapter', () => {
  it('extracts title, company, description and salary from the expected markup', () => {
    const d = doc(`
      <h1 data-testid="job-title">DevOps Engineer</h1>
      <div data-testid="company-name">ITDS</div>
      <div data-testid="job-description">Kubernetes and cloud infrastructure work.</div>
      <div data-testid="salary">20 000 - 25 000 PLN</div>
    `);
    expect(justJoinItAdapter(d)).toEqual({
      title: 'DevOps Engineer',
      company: 'ITDS',
      description: 'Kubernetes and cloud infrastructure work.',
      salary_min: 20000,
      salary_max: 25000,
      currency: 'PLN',
    });
  });

  it('falls back to the bare <h1> and returns only what it finds', () => {
    expect(justJoinItAdapter(doc('<h1>Only Title</h1>'))).toEqual({ title: 'Only Title' });
  });

  it('reads the live 2026 markup: bare h1, ?companies= link, heading-anchored description', () => {
    // Mirrors justjoin.it as rendered 2026-07-21: MUI build-hashed classes, no
    // data-testid hooks anywhere, company inside the offers-filter link.
    const d = doc(`
      <h1 class="mui-1w3djua">Data Engineer</h1>
      <a href="/job-offers/all-locations?companies=B2Bnetwork">
        <h2 class="MuiBox-root mui-1lgfpg4"><svg></svg>B2Bnetwork</h2>
      </a>
      <h3 class="MuiTypography-overline mui-d2ew1h">Job description</h3>
      <div class="MuiBox-root mui-n1fnon"><p>Dołącz do projektu.</p><p>Drugi akapit.</p></div>
    `);
    expect(justJoinItAdapter(d)).toEqual({
      title: 'Data Engineer',
      company: 'B2Bnetwork',
      description: 'Dołącz do projektu.\nDrugi akapit.',
    });
  });

  it('reads employment chips: contract, seniority and work mode', () => {
    // Live top card: leaf MUI boxes with hashed classes; "B2Bnetwork" (company)
    // must not satisfy the B2B chip, and mixed onsite/remote reads as hybrid.
    const d = doc(`
      <h1>Data Engineer</h1>
      <a href="/job-offers/all-locations?companies=B2Bnetwork"><h2>B2Bnetwork</h2></a>
      <div class="mui-a">B2B</div>
      <div class="mui-b">Mid</div>
      <div class="mui-c">3 onsite / 2 remote</div>
    `);
    expect(justJoinItAdapter(d)).toMatchObject({
      company: 'B2Bnetwork',
      contract_type: 'contract',
      seniority: 'mid',
      work_mode: 'hybrid',
    });
  });

  it('maps a Permanent chip to full_time', () => {
    const d = doc('<h1>X</h1><div>Permanent</div><div>Senior</div><div>Remote</div>');
    expect(justJoinItAdapter(d)).toMatchObject({
      contract_type: 'full_time',
      seniority: 'senior',
      work_mode: 'remote',
    });
  });

  it('matches the Polish description heading too', () => {
    const d = doc(`
      <h1>Tytuł</h1>
      <h3>Opis stanowiska</h3>
      <div><p>Treść opisu.</p></div>
    `);
    expect(justJoinItAdapter(d).description).toBe('Treść opisu.');
  });
});
