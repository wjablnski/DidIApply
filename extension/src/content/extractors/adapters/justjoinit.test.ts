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
});
