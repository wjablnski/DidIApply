import { describe, expect, it } from 'vitest';

import type { Job } from '@/types/job';
import { filterJobs, jobMatchesQuery, normalizeForSearch } from './search';

function job(title: string, company: string): Job {
  return { id: title, title, company } as unknown as Job;
}

describe('normalizeForSearch', () => {
  it('lowercases and trims', () => {
    expect(normalizeForSearch('  Senior DevOps  ')).toBe('senior devops');
  });

  it('strips Polish diacritics', () => {
    expect(normalizeForSearch('Żółć jaźń ęśąćń')).toBe('zolc jazn esacn');
  });

  it('folds ł and Ł, which NFD cannot decompose', () => {
    // The classic gap in diacritic stripping: ł is a stroked letter, not a
    // base + combining mark. A Polish-default product must get this right.
    expect(normalizeForSearch('Łódź')).toBe('lodz');
    expect(normalizeForSearch('SPÓŁKA')).toBe('spolka');
  });

  it('handles other Latin diacritics for free', () => {
    expect(normalizeForSearch('Müller & Associés')).toBe('muller & associes');
  });
});

describe('jobMatchesQuery', () => {
  const j = job('Senior Frontend Developer', 'Łódź Software');

  it('matches everything on an empty query', () => {
    expect(jobMatchesQuery(j, '')).toBe(true);
  });

  it('matches a title substring, case-insensitively', () => {
    expect(jobMatchesQuery(j, normalizeForSearch('frontend dev'))).toBe(true);
    expect(jobMatchesQuery(j, normalizeForSearch('SENIOR'))).toBe(true);
  });

  it('matches the company, diacritic-insensitively in both directions', () => {
    expect(jobMatchesQuery(j, normalizeForSearch('lodz'))).toBe(true);
    expect(jobMatchesQuery(j, normalizeForSearch('Łódź'))).toBe(true);
  });

  it('rejects a non-match', () => {
    expect(jobMatchesQuery(j, normalizeForSearch('backend'))).toBe(false);
  });
});

describe('filterJobs', () => {
  const jobs = [
    job('Senior Frontend Developer', 'Brightlane'),
    job('DevOps Engineer', 'Łódź Software'),
    job('UX Designer', 'Nordic Cloud'),
  ];

  it('returns the same array reference for a blank query', () => {
    // Downstream grouping is memoized on the array; identity means no re-work.
    expect(filterJobs(jobs, '')).toBe(jobs);
    expect(filterJobs(jobs, '   ')).toBe(jobs);
  });

  it('filters by title or company', () => {
    expect(filterJobs(jobs, 'developer').map((j) => j.company)).toEqual(['Brightlane']);
    expect(filterJobs(jobs, 'lodz').map((j) => j.title)).toEqual(['DevOps Engineer']);
  });

  it('returns empty when nothing matches', () => {
    expect(filterJobs(jobs, 'backend')).toEqual([]);
  });
});
