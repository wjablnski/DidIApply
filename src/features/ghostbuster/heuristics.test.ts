import { describe, expect, it } from 'vitest';

import {
  dedupeReasons,
  isLlmGhostCode,
  mentionsSalary,
  parseApplicantCount,
  parseDaysAgo,
  runHeuristics,
} from './heuristics';
import { reasonFromCode } from './rules';

describe('parseDaysAgo', () => {
  it.each([
    ['just posted', 0],
    ['Just now', 0],
    ['Posted today', 0],
    ['yesterday', 1],
    ['Posted 45 days ago', 45],
    ['3 weeks ago', 21],
    ['1 month ago', 30],
    ['5 hours ago', 0],
  ])('parses %s → %i', (text, expected) => {
    expect(parseDaysAgo(text)).toBe(expected);
  });

  it('returns null for unknown / empty input', () => {
    expect(parseDaysAgo(undefined)).toBeNull();
    expect(parseDaysAgo('recently')).toBeNull();
  });
});

describe('parseApplicantCount', () => {
  it.each([
    ['Over 200 applicants', 200],
    ['200+ applicants', 200],
    ['1,000 applicants', 1000],
    ['5 applicants', 5],
  ])('parses %s → %i', (text, expected) => {
    expect(parseApplicantCount(text)).toBe(expected);
  });

  it('returns null when there is no number', () => {
    expect(parseApplicantCount(undefined)).toBeNull();
    expect(parseApplicantCount('be an early applicant')).toBeNull();
  });
});

describe('mentionsSalary', () => {
  it.each(['$120k', '€50,000', 'PLN 12000', 'competitive salary', 'wynagrodzenie', '90k per year'])(
    'detects a salary signal in %s',
    (text) => {
      expect(mentionsSalary(text)).toBe(true);
    },
  );

  it('returns false when no salary signal is present', () => {
    expect(mentionsSalary('Join our fast-growing team building great products')).toBe(false);
  });
});

describe('runHeuristics', () => {
  const codes = (text: string, signals: Parameters<typeof runHeuristics>[0]['signals'], hasSalaryFigure = false) =>
    runHeuristics({ text, signals, hasSalaryFigure }).map((r) => r.code);

  it('flags a stale posting older than 30 days', () => {
    expect(codes('salary $100k', { postedDateText: 'Posted 45 days ago' }, true)).toContain('stale_posting');
  });

  it('does not flag a fresh posting', () => {
    expect(codes('salary $100k', { postedDateText: '2 days ago' }, true)).not.toContain('stale_posting');
  });

  it('flags a high applicant count at/above the threshold', () => {
    expect(codes('salary $100k', { applicantCountText: 'Over 200 applicants' }, true)).toContain(
      'high_applicant_count',
    );
  });

  it('flags no salary when neither a figure nor a text mention exists', () => {
    expect(codes('Great team, join us', {}, false)).toContain('no_salary_disclosed');
  });

  it('does not flag no-salary when a figure was extracted', () => {
    expect(codes('Great team', {}, true)).not.toContain('no_salary_disclosed');
  });

  it('does not flag no-salary when the text mentions salary', () => {
    expect(codes('competitive salary offered', {}, false)).not.toContain('no_salary_disclosed');
  });

  it('flags repost when the content script hinted a repost', () => {
    expect(codes('salary $100k', { repostHint: true }, true)).toContain('reposted_frequently');
  });

  it('returns no reasons for a clean, salaried, fresh posting', () => {
    expect(codes('salary $100k', { postedDateText: 'today' }, true)).toEqual([]);
  });

  it('handles a missing signals object', () => {
    const reasons = runHeuristics({ text: 'Great team', hasSalaryFigure: false });
    expect(reasons.map((r) => r.code)).toEqual(['no_salary_disclosed']);
  });
});

describe('dedupeReasons', () => {
  it('keeps the first occurrence of each code across lists', () => {
    const a = [reasonFromCode('reposted_frequently', { weight: 25 })];
    const b = [reasonFromCode('reposted_frequently', { weight: 99 }), reasonFromCode('vague_description')];
    const merged = dedupeReasons(a, b);
    expect(merged.map((r) => r.code)).toEqual(['reposted_frequently', 'vague_description']);
    expect(merged[0].weight).toBe(25);
  });
});

describe('isLlmGhostCode', () => {
  it('accepts prose-derived codes and rejects heuristic-only ones', () => {
    expect(isLlmGhostCode('vague_description')).toBe(true);
    expect(isLlmGhostCode('stale_posting')).toBe(false);
  });
});
