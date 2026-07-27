import { describe, expect, it } from 'vitest';

import type { JobEventType } from '@/types/timeline';
import {
  DUPLICATE_VERDICTS,
  dismissPatch,
  duplicateView,
  isDuplicateVerdict,
  isSuspectedDuplicate,
  mergedAlternateUrls,
  planMerge,
} from './duplicate-resolve';

const created = [{ type: 'created' as JobEventType }];
const withHistory = [
  { type: 'created' as JobEventType },
  { type: 'applied' as JobEventType },
];

describe('isDuplicateVerdict', () => {
  it.each(DUPLICATE_VERDICTS)('accepts %s', (verdict) => {
    expect(isDuplicateVerdict(verdict)).toBe(true);
  });

  it.each([['merged'], ['dismiss'], [''], [null], [undefined], [3]])(
    'rejects %s',
    (value) => {
      expect(isDuplicateVerdict(value)).toBe(false);
    },
  );
});

describe('dismissPatch', () => {
  it('keeps the link when the user says both jobs are real', () => {
    expect(dismissPatch('keep_both')).toEqual({ duplicate_status: 'dismissed' });
  });

  it('cuts the link when the user says the match was wrong', () => {
    expect(dismissPatch('not_duplicate')).toEqual({
      duplicate_status: 'dismissed',
      duplicate_of: null,
    });
  });

  it('sets duplicate_of explicitly to null rather than omitting it', () => {
    // The two verdicts differ *only* in this field, so an absent key would make
    // "not a duplicate" silently behave like "keep both".
    expect('duplicate_of' in dismissPatch('not_duplicate')).toBe(true);
    expect('duplicate_of' in dismissPatch('keep_both')).toBe(false);
  });
});

describe('mergedAlternateUrls', () => {
  const winner = { url: 'https://a.example/job/1', alternate_urls: [] };

  it("remembers where the loser's copy lived", () => {
    expect(mergedAlternateUrls(winner, { url: 'https://b.example/job/9' })).toEqual([
      'https://b.example/job/9',
    ]);
  });

  it("carries over the loser's own alternates", () => {
    const merged = mergedAlternateUrls(winner, {
      url: 'https://b.example/job/9',
      alternate_urls: ['https://c.example/x'],
    });
    expect(merged).toEqual(['https://b.example/job/9', 'https://c.example/x']);
  });

  it("keeps what the winner already knew", () => {
    const merged = mergedAlternateUrls(
      { url: 'https://a.example/job/1', alternate_urls: ['https://old.example/1'] },
      { url: 'https://b.example/job/9' },
    );
    expect(merged).toContain('https://old.example/1');
    expect(merged).toContain('https://b.example/job/9');
  });

  it("never lists the winner's own url as an alternate", () => {
    expect(mergedAlternateUrls(winner, { url: 'https://a.example/job/1' })).toEqual([]);
  });

  it('drops a null loser url instead of storing a hole', () => {
    expect(mergedAlternateUrls(winner, { url: null })).toEqual([]);
  });

  it('deduplicates, so merging twice does not grow the column', () => {
    const once = mergedAlternateUrls(winner, { url: 'https://b.example/job/9' });
    const twice = mergedAlternateUrls(
      { ...winner, alternate_urls: once },
      { url: 'https://b.example/job/9' },
    );
    expect(twice).toEqual(['https://b.example/job/9']);
  });

  it('is sorted, so an unchanged set writes an identical value', () => {
    const merged = mergedAlternateUrls(
      { url: null, alternate_urls: ['https://z.example/1'] },
      { url: 'https://a.example/1', alternate_urls: ['https://m.example/1'] },
    );
    expect(merged).toEqual([
      'https://a.example/1',
      'https://m.example/1',
      'https://z.example/1',
    ]);
  });

  it('tolerates null alternate_urls on either side', () => {
    expect(
      mergedAlternateUrls(
        { url: 'https://a.example/1', alternate_urls: null },
        { url: 'https://b.example/1', alternate_urls: null },
      ),
    ).toEqual(['https://b.example/1']);
  });
});

describe('planMerge', () => {
  const winner = { id: 'older', url: 'https://a.example/job/1', alternate_urls: [] };

  it('absorbs a freshly captured duplicate', () => {
    const plan = planMerge({
      winner,
      loser: { id: 'newer', url: 'https://b.example/job/9', events: created },
    });
    expect(plan).toEqual({
      ok: true,
      winnerPatch: {
        alternate_urls: ['https://b.example/job/9'],
        duplicate_status: 'merged',
      },
      deleteId: 'newer',
    });
  });

  it('refuses once the newer card has its own history (Spec 18 §4)', () => {
    const plan = planMerge({
      winner,
      loser: { id: 'newer', url: 'https://b.example/job/9', events: withHistory },
    });
    expect(plan).toEqual({ ok: false, reason: 'has_history' });
  });

  it('names the reason, because the UI explains rather than hides', () => {
    const plan = planMerge({
      winner,
      loser: { id: 'newer', url: null, events: withHistory },
    });
    expect(plan.ok).toBe(false);
    expect(plan.ok === false && plan.reason).toBe('has_history');
  });

  it('refuses to merge a card into itself', () => {
    expect(
      planMerge({ winner, loser: { id: 'older', url: winner.url, events: created } }),
    ).toEqual({ ok: false, reason: 'same_card' });
  });

  it('merges a loser that has no url at all', () => {
    const plan = planMerge({
      winner,
      loser: { id: 'newer', url: null, events: [] },
    });
    expect(plan).toEqual({
      ok: true,
      winnerPatch: { alternate_urls: [], duplicate_status: 'merged' },
      deleteId: 'newer',
    });
  });
});

describe('isSuspectedDuplicate', () => {
  it('is true only while the card is still asking', () => {
    expect(isSuspectedDuplicate({ duplicate_of: 'x', duplicate_status: 'suspected' })).toBe(
      true,
    );
  });

  it.each([
    ['dismissed' as const, 'x'],
    ['merged' as const, null],
    [null, 'x'],
    ['suspected' as const, null],
  ])('is false for status %s / link %s', (duplicate_status, duplicate_of) => {
    expect(isSuspectedDuplicate({ duplicate_of, duplicate_status })).toBe(false);
  });
});

describe('duplicateView', () => {
  const other = {
    id: 'older',
    title: 'React Developer',
    company: 'Acme',
    status: 'applied' as const,
  };

  it('renders nothing for a card that is not flagged', () => {
    expect(
      duplicateView({ duplicate_of: null, duplicate_status: null }, [other], created),
    ).toBeNull();
  });

  it('renders nothing once the user has answered', () => {
    expect(
      duplicateView({ duplicate_of: 'older', duplicate_status: 'dismissed' }, [other], created),
    ).toBeNull();
  });

  it('offers merge while the flagged card has only its creation', () => {
    expect(
      duplicateView({ duplicate_of: 'older', duplicate_status: 'suspected' }, [other], created),
    ).toEqual({ other, canMerge: true, mergeBlockedBy: null });
  });

  it('withholds merge, with a reason, once the card has real history', () => {
    expect(
      duplicateView(
        { duplicate_of: 'older', duplicate_status: 'suspected' },
        [other],
        withHistory,
      ),
    ).toEqual({ other, canMerge: false, mergeBlockedBy: 'has_history' });
  });

  it('degrades when the earlier card is already gone', () => {
    expect(
      duplicateView({ duplicate_of: 'older', duplicate_status: 'suspected' }, [], created),
    ).toEqual({ other: null, canMerge: false, mergeBlockedBy: 'missing_other' });
  });
});
