import { describe, expect, it } from 'vitest';

import type { ExtractedJobDraft } from '@/types/parse-job';
import {
  dedupeReasons,
  hasDataHarvestSignals,
  hasEvergreenLanguage,
  isCompanyDomainMismatch,
  isExpired,
  isVagueDescription,
  mentionsSalary,
  parseApplicantCount,
  parseDaysAgo,
  postedDaysAgo,
  runHeuristics,
} from './heuristics';
import { reasonFromCode } from './rules';

const NOW = new Date('2026-07-09T00:00:00.000Z');
const BOARD = 'https://www.linkedin.com/jobs/1';
// >200 chars, no salary/evergreen/harvest phrasing → triggers no reason on its own.
const CLEAN_DESC =
  'We are hiring a backend engineer to design and build our internal platform. You will own services end to end, mentor peers, and collaborate closely with product and design across several squads to ship reliable software every single week.';

function draft(overrides: Partial<ExtractedJobDraft> = {}): ExtractedJobDraft {
  return {
    title: 'Engineer',
    company: 'Acme',
    salary_min: 100_000,
    salary_max: null,
    currency: 'USD',
    work_mode: 'remote',
    contract_type: 'full_time',
    seniority: null,
    description: CLEAN_DESC,
    url: null,
    postedAt: null,
    validThrough: null,
    ...overrides,
  };
}

function codes(
  extracted: ExtractedJobDraft,
  extra: { signals?: Parameters<typeof runHeuristics>[0]['signals']; sourceUrl?: string } = {},
): string[] {
  return runHeuristics({
    extracted,
    signals: extra.signals,
    sourceUrl: extra.sourceUrl ?? BOARD,
    now: NOW,
  }).map((r) => r.code);
}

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

describe('postedDaysAgo', () => {
  it('prefers the real postedAt date', () => {
    expect(postedDaysAgo('2026-06-09T00:00:00.000Z', '3 days ago', NOW)).toBe(30);
  });
  it('falls back to relative text when postedAt is null or unparseable', () => {
    expect(postedDaysAgo(null, '3 weeks ago', NOW)).toBe(21);
    expect(postedDaysAgo('not-a-date', 'today', NOW)).toBe(0);
  });
  it('returns null when nothing is known', () => {
    expect(postedDaysAgo(null, undefined, NOW)).toBeNull();
  });
});

describe('isExpired', () => {
  it('is true when validThrough is in the past', () => {
    expect(isExpired('2026-06-01T00:00:00.000Z', NOW)).toBe(true);
  });
  it('is false for a future or missing or invalid date', () => {
    expect(isExpired('2026-12-01T00:00:00.000Z', NOW)).toBe(false);
    expect(isExpired(null, NOW)).toBe(false);
    expect(isExpired('garbage', NOW)).toBe(false);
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

describe('isVagueDescription', () => {
  it('treats a present-but-thin description as vague', () => {
    expect(isVagueDescription('Apply now, more soon.')).toBe(true);
  });
  it('does not treat a missing description as vague (extraction gap)', () => {
    expect(isVagueDescription(null)).toBe(false);
  });
  it('does not flag a rich description', () => {
    expect(isVagueDescription(CLEAN_DESC)).toBe(false);
  });
});

describe('hasEvergreenLanguage', () => {
  it.each(['We are always hiring great people', 'building our talent pipeline', 'Ciągła rekrutacja'])(
    'detects evergreen phrasing in %s',
    (text) => {
      expect(hasEvergreenLanguage(text)).toBe(true);
    },
  );
  it('returns false for a normal description', () => {
    expect(hasEvergreenLanguage(CLEAN_DESC)).toBe(false);
  });
});

describe('hasDataHarvestSignals', () => {
  it.each([
    'Send your CV to jobs@harvest.example',
    'apply through our external portal',
    'Contact us on WhatsApp',
    'a small registration fee applies',
  ])('detects a harvest signal in %s', (text) => {
    expect(hasDataHarvestSignals(text)).toBe(true);
  });
  it('returns false for a normal description', () => {
    expect(hasDataHarvestSignals(CLEAN_DESC)).toBe(false);
  });
});

describe('isCompanyDomainMismatch', () => {
  it('flags a company that is absent from its own-site domain', () => {
    expect(isCompanyDomainMismatch('Acme', 'https://randomsite.example/jobs/1')).toBe(true);
  });
  it('never flags on a known job board', () => {
    expect(isCompanyDomainMismatch('Acme', 'https://www.linkedin.com/jobs/1')).toBe(false);
  });
  it('does not flag when the company appears in the domain', () => {
    expect(isCompanyDomainMismatch('Acme', 'https://acme.example/careers')).toBe(false);
  });
  it('is conservative for tiny tokens or bad urls', () => {
    expect(isCompanyDomainMismatch('X', 'https://y.example')).toBe(false);
    expect(isCompanyDomainMismatch('Acme', 'not-a-url')).toBe(false);
  });
});

describe('runHeuristics', () => {
  it('flags a stale posting from the real postedAt date', () => {
    expect(codes(draft({ postedAt: '2026-05-01T00:00:00.000Z' }))).toContain('stale_posting');
  });

  it('flags stale from relative text when postedAt is absent', () => {
    expect(codes(draft(), { signals: { postedDateText: 'Posted 45 days ago' } })).toContain('stale_posting');
  });

  it('does not flag a fresh posting', () => {
    expect(codes(draft({ postedAt: '2026-07-05T00:00:00.000Z' }))).not.toContain('stale_posting');
  });

  it('flags an expired posting', () => {
    expect(codes(draft({ validThrough: '2026-06-01T00:00:00.000Z' }))).toContain('expired_posting');
  });

  it('flags a high applicant count at/above the threshold', () => {
    expect(codes(draft(), { signals: { applicantCountText: 'Over 200 applicants' } })).toContain(
      'high_applicant_count',
    );
  });

  it('flags no salary when neither a figure nor a text mention exists', () => {
    expect(codes(draft({ salary_min: null, salary_max: null }))).toContain('no_salary_disclosed');
  });

  it('does not flag no-salary when a figure was extracted', () => {
    expect(codes(draft({ salary_min: 100 }))).not.toContain('no_salary_disclosed');
  });

  it('does not flag no-salary when the description mentions salary', () => {
    expect(
      codes(draft({ salary_min: null, salary_max: null, description: 'We offer a competitive salary.' })),
    ).not.toContain('no_salary_disclosed');
  });

  it('flags repost when the content script hinted a repost', () => {
    expect(codes(draft(), { signals: { repostHint: true } })).toContain('reposted_frequently');
  });

  it('flags a vague description', () => {
    expect(codes(draft({ description: 'Apply now.' }))).toContain('vague_description');
  });

  it('flags evergreen language and data-harvest signals from the description', () => {
    const found = codes(draft({ description: 'We are always hiring. Send your CV to x@y.example.' }));
    expect(found).toContain('evergreen_language');
    expect(found).toContain('data_harvest_signals');
  });

  it('flags a company/domain mismatch off a job board', () => {
    expect(codes(draft(), { sourceUrl: 'https://randomsite.example/jobs/1' })).toContain('mismatched_company');
  });

  it('returns no reasons for a clean posting on a job board', () => {
    expect(codes(draft({ postedAt: '2026-07-07T00:00:00.000Z' }))).toEqual([]);
  });

  it('handles a missing signals object', () => {
    const reasons = runHeuristics({ extracted: draft(), sourceUrl: BOARD, now: NOW });
    expect(reasons.map((r) => r.code)).toEqual([]);
  });

  it('defaults now to the current time when not injected', () => {
    // A far-future validThrough is never expired regardless of the real clock.
    const reasons = runHeuristics({
      extracted: draft({ validThrough: '2999-01-01T00:00:00.000Z' }),
      sourceUrl: BOARD,
    });
    expect(reasons.map((r) => r.code)).not.toContain('expired_posting');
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
