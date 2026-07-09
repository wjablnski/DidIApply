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
});
