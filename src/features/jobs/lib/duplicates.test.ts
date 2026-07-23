import { describe, expect, it } from 'vitest';

import {
  bigrams,
  canMergeAway,
  companyMatches,
  type DuplicateCandidate,
  diceCoefficient,
  findDuplicate,
  isDuplicatePair,
  isRepostFromHistory,
  normalizeCompany,
  normalizeTitle,
  priorPostingFrom,
  REPOST_MIN_AGE_DAYS,
  TITLE_SIMILARITY_THRESHOLD,
  titleSimilarity,
} from './duplicates';

const NOW = new Date('2026-07-23T12:00:00.000Z');

function daysBefore(days: number): string {
  return new Date(NOW.getTime() - days * 86_400_000).toISOString();
}

function candidate(over: Partial<DuplicateCandidate> = {}): DuplicateCandidate {
  return {
    id: 'a1',
    title: 'React Developer',
    company: 'Acme',
    url: 'https://justjoin.it/offers/acme-react',
    alternate_urls: [],
    created_at: daysBefore(1),
    ...over,
  };
}

describe('exported constants', () => {
  // Pinned deliberately: these are the two numbers the whole feature's behaviour
  // turns on, and changing one silently is how a matcher starts merging real
  // applications. A deliberate change updates the test with the reasoning.
  it('pins the title similarity threshold', () => {
    expect(TITLE_SIMILARITY_THRESHOLD).toBe(0.82);
  });

  it('pins the minimum repost age', () => {
    expect(REPOST_MIN_AGE_DAYS).toBe(30);
  });
});

describe('normalizeCompany', () => {
  it('folds case and diacritics, including the stroked ł', () => {
    expect(normalizeCompany('Żabka Polska')).toBe('zabka polska');
    expect(normalizeCompany('ŁÓDŹ Software')).toBe('lodz software');
  });

  it.each([
    ['Acme Sp. z o.o.', 'acme'],
    ['Acme sp. z o. o.', 'acme'],
    ['Acme Spółka z o.o.', 'acme'],
    ['Acme S.A.', 'acme'],
    ['Acme SA', 'acme'],
    ['Acme Sp. k.', 'acme'],
    ['Acme Sp. j.', 'acme'],
    ['Acme Ltd', 'acme'],
    ['Acme Limited', 'acme'],
    ['Acme GmbH', 'acme'],
    ['Acme Inc.', 'acme'],
    ['Acme LLC', 'acme'],
    ['Acme S.R.L.', 'acme'],
  ])('strips the legal suffix from %s', (input, expected) => {
    expect(normalizeCompany(input)).toBe(expected);
  });

  it('peels stacked suffixes', () => {
    // Genuinely common in Polish filings, and the two boards rarely agree on how
    // much of it to print.
    expect(normalizeCompany('Acme Polska Sp. z o.o. Sp. k.')).toBe('acme polska');
  });

  it('does not eat a suffix that is part of a word', () => {
    // "atlas" ends in "as", "elsa" in "sa" — neither is a legal form, and a
    // regex without \b would silently rename both companies.
    expect(normalizeCompany('Atlas')).toBe('atlas');
    expect(normalizeCompany('Elsa')).toBe('elsa');
    expect(normalizeCompany('Sagra')).toBe('sagra');
  });
});

describe('normalizeTitle', () => {
  it.each([
    'React Developer (m/f/d)',
    'React Developer (m/k)',
    'React Developer (k/m)',
    'React Developer m/w/d',
  ])('strips the gender tag from %s', (input) => {
    expect(normalizeTitle(input)).toBe('react developer');
  });

  it('keeps + and # so C++ and C# survive', () => {
    expect(normalizeTitle('C++ Developer')).toBe('c++ developer');
    expect(normalizeTitle('C# Developer')).toBe('c# developer');
  });

  it('does NOT fold seniority away', () => {
    // The regression test that keeps Spec 18 §3.1 honest. If a future
    // "improvement" strips seniority, this fails before the matcher starts
    // merging a senior role into its mid-level sibling.
    expect(normalizeTitle('Senior React Developer')).toBe('senior react developer');
    expect(normalizeTitle('Starszy Programista')).toBe('starszy programista');
  });

  it('does NOT fold location or stack qualifiers away', () => {
    expect(normalizeTitle('React Developer Kraków')).toBe('react developer krakow');
    expect(normalizeTitle('Developer (Python)')).toBe('developer python');
  });
});

describe('bigrams', () => {
  it('splits into overlapping character pairs', () => {
    expect(bigrams('react')).toEqual(['re', 'ea', 'ac', 'ct']);
  });

  it('yields nothing below two characters', () => {
    expect(bigrams('')).toEqual([]);
    expect(bigrams('a')).toEqual([]);
  });
});

describe('diceCoefficient', () => {
  it('scores identical strings 1', () => {
    expect(diceCoefficient('react developer', 'react developer')).toBe(1);
  });

  it('scores two empty strings 0, not 1 and never NaN', () => {
    // "Equally absent" is not "the same job" — and the naive 2*0/(0+0) is NaN,
    // which compares false against the threshold by accident rather than by
    // decision.
    const score = diceCoefficient('', '');
    expect(score).toBe(0);
    expect(Number.isNaN(score)).toBe(false);
  });

  it('scores a one-character title 0 rather than NaN', () => {
    expect(diceCoefficient('a', 'a')).toBe(0);
    expect(diceCoefficient('a', 'react developer')).toBe(0);
  });

  it('counts a repeated bigram once per occurrence', () => {
    // Multiset, not set: "aaaa" against "aa" is not a full match.
    expect(diceCoefficient('aaaa', 'aa')).toBeCloseTo((2 * 1) / (3 + 1), 5);
  });

  it('is symmetric', () => {
    expect(diceCoefficient('java developer', 'java architect')).toBeCloseTo(
      diceCoefficient('java architect', 'java developer'),
      10,
    );
  });
});

describe('titleSimilarity against the threshold', () => {
  it.each([
    ['Programista Java', 'Programisty Java'],
    ['Starszy Programista Java', 'Starszym Programistą Java'],
    ['Frontend Developer', 'Front-end Developer'],
    ['Młodszy Specjalista ds. Księgowości', 'Mlodszy Specjalista ds. Ksiegowosci'],
    ['React Developer (m/f/d)', 'React Developer'],
  ])('treats %s / %s as the same job', (a, b) => {
    expect(titleSimilarity(a, b)).toBeGreaterThanOrEqual(TITLE_SIMILARITY_THRESHOLD);
  });

  it.each([
    // The binding constraint: 0.80, two points under the threshold.
    ['Senior React Developer', 'React Developer'],
    ['Senior Java Developer', 'Java Developer'],
    ['Product Manager', 'Project Manager'],
    ['Java Developer', 'Java Architect'],
    ['Backend Developer', 'Frontend Developer'],
    ['Data Engineer', 'Data Scientist'],
  ])('treats %s / %s as different jobs', (a, b) => {
    expect(titleSimilarity(a, b)).toBeLessThan(TITLE_SIMILARITY_THRESHOLD);
  });
});

describe('companyMatches — the hard gate', () => {
  it('matches on equality after folding', () => {
    expect(companyMatches('Acme Sp. z o.o.', 'ACME')).toBe(true);
  });

  it('matches on containment', () => {
    expect(companyMatches('Acme', 'Acme Poland')).toBe(true);
    expect(companyMatches('Acme Poland', 'Acme')).toBe(true);
  });

  it('rejects similar-but-different employers whatever the titles say', () => {
    // The reason the gate is exact and not fuzzy. These are unrelated companies
    // that a fuzzy company comparison scores around a half — loose enough that
    // any threshold low enough to catch real spelling variants would also pair
    // every posting at one with every posting at the other.
    expect(companyMatches('Netguru', 'Netcompany')).toBe(false);
    expect(companyMatches('SoftServe', 'SoftSwiss')).toBe(false);
    expect(companyMatches('Grupa Pracuj', 'Grupa Azoty')).toBe(false);
    expect(diceCoefficient('softserve', 'softswiss')).toBeGreaterThan(0.4);
  });

  it('accepts a corporate family, because a match only asks a question', () => {
    // "Allegro" / "Allegro Pay" passes on containment. Two roles inside one
    // group is a reasonable thing to be asked about; nothing is merged without
    // the user saying so (Spec 18 §2).
    expect(companyMatches('Allegro', 'Allegro Pay')).toBe(true);
  });

  it('rejects containment inside a longer word', () => {
    // "Acme" is inside "Acmetric" as a substring but not as a name.
    expect(companyMatches('Acme', 'Acmetric')).toBe(false);
  });

  it('rejects a containment match shorter than three characters', () => {
    expect(companyMatches('AB', 'AB Software')).toBe(false);
  });

  it('rejects when either side folds to nothing', () => {
    expect(companyMatches('', 'Acme')).toBe(false);
    expect(companyMatches('Sp. z o.o.', 'Acme')).toBe(false);
  });
});

describe('isDuplicatePair', () => {
  const subject = { title: 'React Developer', company: 'Acme', url: null };

  it('requires both the company gate and the title score', () => {
    expect(isDuplicatePair(subject, candidate())).toBe(true);
  });

  it('fails on the company even with an identical title', () => {
    expect(isDuplicatePair(subject, candidate({ company: 'Globex' }))).toBe(false);
  });

  it('fails on the title even at the same company', () => {
    expect(isDuplicatePair(subject, candidate({ title: 'Office Manager' }))).toBe(false);
  });
});

describe('findDuplicate', () => {
  const subject = {
    title: 'React Developer',
    company: 'Acme',
    url: 'https://pracuj.pl/oferta/999',
  };

  it('returns null when nothing matches', () => {
    expect(findDuplicate(subject, [candidate({ company: 'Globex' })])).toBeNull();
  });

  it('returns null against an empty board', () => {
    expect(findDuplicate(subject, [])).toBeNull();
  });

  it('keeps the EARLIEST match, not the best-scoring one', () => {
    // `duplicate_of` points at the card a merge would keep, and that is the one
    // holding the Phase 17 timeline. A newer, closer-scoring card is the wrong
    // merge target however good its score is.
    const older = candidate({ id: 'older', title: 'React.js Developer', created_at: daysBefore(40) });
    const newer = candidate({ id: 'newer', title: 'React Developer', created_at: daysBefore(2) });

    expect(titleSimilarity(subject.title, newer.title)).toBeGreaterThan(
      titleSimilarity(subject.title, older.title),
    );
    expect(findDuplicate(subject, [newer, older])?.job.id).toBe('older');
  });

  it('reports the similarity of the match it returned', () => {
    const match = findDuplicate(subject, [candidate()]);
    expect(match?.similarity).toBe(1);
  });

  it('flags sameUrl when the candidate already carries that URL', () => {
    const match = findDuplicate(subject, [candidate({ url: subject.url })]);
    expect(match?.sameUrl).toBe(true);
  });

  it('flags sameUrl when the URL was merged into the candidate earlier', () => {
    const match = findDuplicate(subject, [candidate({ alternate_urls: [subject.url] })]);
    expect(match?.sameUrl).toBe(true);
  });

  it('treats a null URL as not the same URL', () => {
    // A manual entry with no link must never look like a re-capture of one.
    const match = findDuplicate({ ...subject, url: null }, [candidate({ url: null })]);
    expect(match?.sameUrl).toBe(false);
  });

  it('tolerates a null alternate_urls column', () => {
    const match = findDuplicate(subject, [candidate({ alternate_urls: null })]);
    expect(match?.sameUrl).toBe(false);
  });
});

describe('priorPostingFrom', () => {
  it('is undefined without a match', () => {
    expect(priorPostingFrom(null)).toBeUndefined();
  });

  it('narrows a match to the first-seen date and the URL question', () => {
    const match = findDuplicate(
      { title: 'React Developer', company: 'Acme', url: 'https://other.example/1' },
      [candidate({ created_at: daysBefore(40) })],
    );
    expect(priorPostingFrom(match)).toEqual({ firstSeenAt: daysBefore(40), sameUrl: false });
  });
});

describe('isRepostFromHistory', () => {
  it('fires on a different URL older than the floor', () => {
    expect(isRepostFromHistory({ firstSeenAt: daysBefore(45), sameUrl: false }, NOW)).toBe(true);
  });

  it('fires exactly at the floor', () => {
    expect(
      isRepostFromHistory({ firstSeenAt: daysBefore(REPOST_MIN_AGE_DAYS), sameUrl: false }, NOW),
    ).toBe(true);
  });

  it('does not fire one day under the floor', () => {
    expect(
      isRepostFromHistory({ firstSeenAt: daysBefore(REPOST_MIN_AGE_DAYS - 1), sameUrl: false }, NOW),
    ).toBe(false);
  });

  it('does not fire on a same-week multi-board campaign', () => {
    // The whole reason the floor exists: Phase 19 covers eight boards, and one
    // role posted to four of them on one day is ordinary recruitment, not a ghost.
    expect(isRepostFromHistory({ firstSeenAt: daysBefore(0), sameUrl: false }, NOW)).toBe(false);
  });

  it('does not fire on a re-capture of the same URL, however old', () => {
    expect(isRepostFromHistory({ firstSeenAt: daysBefore(400), sameUrl: true }, NOW)).toBe(false);
  });

  it('does not fire without a prior posting', () => {
    expect(isRepostFromHistory(undefined, NOW)).toBe(false);
  });

  it('scores nothing on an unparseable date rather than assuming "very old"', () => {
    expect(isRepostFromHistory({ firstSeenAt: 'not a date', sameUrl: false }, NOW)).toBe(false);
  });
});

describe('canMergeAway', () => {
  it('allows a card whose only event is its own creation', () => {
    expect(canMergeAway([{ type: 'created' }])).toBe(true);
  });

  it('allows a card with no events at all', () => {
    expect(canMergeAway([])).toBe(true);
  });

  it('withholds the merge once the card has been applied to', () => {
    // The merge deletes the row and job_events cascades with it — an `applied`
    // event is a Spec 14 fact, so the merge stops being lossless.
    expect(canMergeAway([{ type: 'created' }, { type: 'applied' }])).toBe(false);
  });

  it('withholds the merge once the card has moved lanes', () => {
    expect(canMergeAway([{ type: 'created' }, { type: 'status_changed' }])).toBe(false);
  });

  it('withholds it for a job captured straight into applied', () => {
    // The trigger writes `applied` at INSERT time here — same fact, same answer.
    expect(canMergeAway([{ type: 'created' }, { type: 'applied' }])).toBe(false);
  });
});
