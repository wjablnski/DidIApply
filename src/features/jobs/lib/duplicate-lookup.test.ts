import { describe, expect, it, vi } from 'vitest';

import {
  detectDuplicate,
  duplicateColumns,
  DUPLICATE_CANDIDATE_COLUMNS,
} from './duplicate-lookup';
import type { DuplicateCandidate } from './duplicates';

const subject = { title: 'React Developer', company: 'Acme', url: 'https://pracuj.pl/oferta/1' };

const existing: DuplicateCandidate = {
  id: 'older',
  title: 'React Developer',
  company: 'Acme Sp. z o.o.',
  url: 'https://justjoin.it/offers/acme-react',
  alternate_urls: [],
  created_at: '2026-05-01T00:00:00.000Z',
  status: 'applied',
};

describe('DUPLICATE_CANDIDATE_COLUMNS', () => {
  it('names an explicit column list, never a star', () => {
    expect(DUPLICATE_CANDIDATE_COLUMNS).not.toContain('*');
  });

  it('includes alternate_urls, without which a merged URL reads as a repost', () => {
    expect(DUPLICATE_CANDIDATE_COLUMNS).toContain('alternate_urls');
  });
});

describe('detectDuplicate', () => {
  it('returns the match found among the loaded candidates', async () => {
    const match = await detectDuplicate(subject, async () => [existing]);
    expect(match?.job.id).toBe('older');
  });

  it('returns null when nothing matches', async () => {
    const match = await detectDuplicate(subject, async () => [
      { ...existing, company: 'Globex' },
    ]);
    expect(match).toBeNull();
  });

  it('returns null — never throws — when the candidate query fails', async () => {
    // The capture path runs unattended during a navigation. A matcher outage has
    // to degrade to an unflagged row, not to a lost application (Spec 18 §2).
    const load = vi.fn().mockRejectedValue(new Error('PGRST timeout'));
    await expect(detectDuplicate(subject, load)).resolves.toBeNull();
    expect(load).toHaveBeenCalledOnce();
  });
});

describe('duplicateColumns', () => {
  it('flags the row as suspected against the matched card', async () => {
    const match = await detectDuplicate(subject, async () => [existing]);
    expect(duplicateColumns(match)).toEqual({
      duplicate_of: 'older',
      duplicate_status: 'suspected',
    });
  });

  it('is spreadable with nulls when nothing matched', () => {
    // Nulls rather than an empty object, so the caller never branches: a row that
    // matched nothing is genuinely "never flagged".
    expect(duplicateColumns(null)).toEqual({ duplicate_of: null, duplicate_status: null });
  });
});
