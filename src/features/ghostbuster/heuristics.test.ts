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
    // Polish — full and LinkedIn-abbreviated units
    ['wczoraj', 1],
    ['dzisiaj', 0],
    ['przed chwilą', 0],
    ['4 miesiące temu', 120],
    ['2 tyg. temu', 14],
    ['23 godz. temu', 0],
    ['5 dni temu', 5],
    ['rok temu', 365],
    ['miesiąc temu', 30],
    ['tydzień temu', 7],
    ['a week ago', 7],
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
  // Every board the extension captures from belongs in JOB_BOARD_HOSTS: the rule
  // asks whether the company owns the domain, and on a board it never does.
  // Phase 19 shipped five boards without adding them, so each capture carried a
  // false `company_domain_mismatch` into its ghost score.
  it.each([
    'https://nofluffjobs.com/pl/job/acme-dev',
    'https://theprotocol.it/szczegoly/praca/dev,oferta,123',
    'https://bulldogjob.pl/companies/jobs/1-dev',
    'https://bulldogjob.com/companies/jobs/1-dev',
    'https://rocketjobs.pl/oferta-pracy/dev',
    'https://pl.indeed.com/viewjob?jk=abc',
    'https://justjoin.it/offers/dev',
    'https://www.pracuj.pl/praca/dev,oferta,1',
  ])('never flags on a board the extension captures from: %s', (url) => {
    expect(isCompanyDomainMismatch('Acme', url)).toBe(false);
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

  it('escalates weight and severity past 90 days', () => {
    const veryStale = runHeuristics({
      extracted: draft(),
      signals: { postedDateText: '4 miesiące temu' },
      sourceUrl: BOARD,
      now: NOW,
    }).find((r) => r.code === 'stale_posting');
    expect(veryStale).toMatchObject({ weight: 45, severity: 'high' });

    const mildlyStale = runHeuristics({
      extracted: draft(),
      signals: { postedDateText: '6 weeks ago' },
      sourceUrl: BOARD,
      now: NOW,
    }).find((r) => r.code === 'stale_posting');
    expect(mildlyStale).toMatchObject({ weight: 20, severity: 'medium' });
  });

  it('flags a high applicant count at/above the threshold, Polish phrasing included', () => {
    expect(codes(draft(), { signals: { applicantCountText: 'Over 200 applicants' } })).toContain(
      'high_applicant_count',
    );
    expect(codes(draft(), { signals: { applicantCountText: '98 kandydatów' } })).toContain(
      'high_applicant_count',
    );
    expect(codes(draft(), { signals: { applicantCountText: '12 kandydatów' } })).not.toContain(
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

  // Spec 18 §5 — the user's own board is a better repost detector than a marker
  // the page chose to publish.
  describe('repost from the user’s own history', () => {
    const seenDaysAgo = (days: number) =>
      new Date(NOW.getTime() - days * 86_400_000).toISOString();

    function repostCodes(priorPosting?: { firstSeenAt: string; sameUrl: boolean }, hint?: boolean) {
      return runHeuristics({
        extracted: draft(),
        signals: hint === undefined ? undefined : { repostHint: hint },
        sourceUrl: BOARD,
        priorPosting,
        now: NOW,
      }).map((r) => r.code);
    }

    it('flags a different URL first seen 31 days ago', () => {
      expect(repostCodes({ firstSeenAt: seenDaysAgo(31), sameUrl: false })).toContain(
        'reposted_frequently',
      );
    });

    it('does not flag a different URL first seen 3 days ago', () => {
      // A role posted to four boards the same week is a recruitment campaign,
      // not a ghost — and Phase 19 made that case far more common.
      expect(repostCodes({ firstSeenAt: seenDaysAgo(3), sameUrl: false })).not.toContain(
        'reposted_frequently',
      );
    });

    it('does not flag the same URL at any age', () => {
      expect(repostCodes({ firstSeenAt: seenDaysAgo(400), sameUrl: true })).not.toContain(
        'reposted_frequently',
      );
    });

    it('does not flag when there is no prior posting', () => {
      expect(repostCodes(undefined)).not.toContain('reposted_frequently');
    });

    it('produces exactly ONE reason when the hint and the history both fire', () => {
      // Two sources, one fact. Two pushes would double-count 25 points and show
      // the user the same sentence twice — dedupeReasons merges separate lists,
      // not two pushes inside one run.
      const found = repostCodes({ firstSeenAt: seenDaysAgo(60), sameUrl: false }, true).filter(
        (code) => code === 'reposted_frequently',
      );
      expect(found).toHaveLength(1);
    });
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
