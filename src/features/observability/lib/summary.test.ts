import { describe, expect, it } from 'vitest';

import { summarizeFailures, type ParseFailureRow } from './summary';

const NOW = new Date('2026-07-27T12:00:00.000Z');

function row(partial: Partial<ParseFailureRow> & Pick<ParseFailureRow, 'at' | 'code'>): ParseFailureRow {
  return {
    board_host: null,
    extractor: null,
    completeness: null,
    ext_version: null,
    ...partial,
  };
}

describe('summarizeFailures', () => {
  const rows: ParseFailureRow[] = [
    row({ at: '2026-07-25T10:00:00Z', code: 'unparseable_content', board_host: 'nofluffjobs.com' }),
    row({ at: '2026-07-25T20:00:00Z', code: 'unparseable_content', board_host: 'nofluffjobs.com' }),
    row({ at: '2026-07-26T08:00:00Z', code: 'internal_error', board_host: 'pracuj.pl' }),
    row({ at: '2026-07-26T09:00:00Z', code: 'unparseable_content', board_host: 'nofluffjobs.com' }),
    row({ at: '2026-07-27T01:00:00Z', code: 'unparseable_content', board_host: 'linkedin.com' }),
    // A fail-open event: separate axis, never a board or a timeline entry.
    row({ at: '2026-07-26T05:00:00Z', code: 'rate_limit_store_unavailable', extractor: 'parse-job:ip' }),
    // Out of window: older than the 30-day cutoff, and a future timestamp.
    row({ at: '2026-06-01T00:00:00Z', code: 'unparseable_content', board_host: 'nofluffjobs.com' }),
    row({ at: '2026-08-01T00:00:00Z', code: 'internal_error', board_host: 'pracuj.pl' }),
  ];

  const summary = summarizeFailures(rows, { now: NOW });

  it('separates parse failures from fail-open events', () => {
    expect(summary.parseFailureTotal).toBe(5);
    expect(summary.failOpenTotal).toBe(1);
  });

  it('excludes rows outside the window from every count', () => {
    // The 06-01 and 08-01 rows are gone: nofluffjobs stays at 3, pracuj at 1.
    const nofluff = summary.byBoard.find((b) => b.host === 'nofluffjobs.com');
    expect(nofluff?.count).toBe(3);
    expect(summary.byBoard.reduce((n, b) => n + b.count, 0)).toBe(5);
  });

  it('ranks boards by count descending, breaking ties alphabetically', () => {
    expect(summary.byBoard).toEqual([
      { host: 'nofluffjobs.com', count: 3 },
      { host: 'linkedin.com', count: 1 },
      { host: 'pracuj.pl', count: 1 },
    ]);
  });

  it('lists the distinct parse-failure codes, sorted', () => {
    expect(summary.codes).toEqual(['internal_error', 'unparseable_content']);
  });

  it('buckets the timeline by UTC day, ascending, parse failures only', () => {
    expect(summary.timeline.map((d) => d.day)).toEqual([
      '2026-07-25',
      '2026-07-26',
      '2026-07-27',
    ]);
    const [d25, d26, d27] = summary.timeline;
    expect(d25).toEqual({ day: '2026-07-25', total: 2, byCode: [{ code: 'unparseable_content', count: 2 }] });
    expect(d26.total).toBe(2);
    // Two codes on the 26th, count-tied, so alphabetical.
    expect(d26.byCode).toEqual([
      { code: 'internal_error', count: 1 },
      { code: 'unparseable_content', count: 1 },
    ]);
    expect(d27.total).toBe(1);
  });

  it('echoes the window length', () => {
    expect(summary.windowDays).toBe(30);
    expect(summarizeFailures(rows, { now: NOW, windowDays: 7 }).windowDays).toBe(7);
  });

  it('counts a parse failure with no host in the total and timeline but not byBoard', () => {
    const noHost = summarizeFailures(
      [row({ at: '2026-07-26T10:00:00Z', code: 'internal_error' })],
      { now: NOW },
    );
    expect(noHost.parseFailureTotal).toBe(1);
    expect(noHost.byBoard).toEqual([]);
    expect(noHost.timeline).toHaveLength(1);
    expect(noHost.timeline[0].total).toBe(1);
  });

  it('includes a row exactly at the cutoff boundary', () => {
    const cutoffIso = new Date(NOW.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const atCutoff = summarizeFailures(
      [row({ at: cutoffIso, code: 'unparseable_content', board_host: 'pracuj.pl' })],
      { now: NOW },
    );
    expect(atCutoff.parseFailureTotal).toBe(1);
  });

  it('ignores a row with an unparseable timestamp rather than throwing', () => {
    const bad = summarizeFailures(
      [row({ at: 'not-a-date', code: 'internal_error', board_host: 'pracuj.pl' })],
      { now: NOW },
    );
    expect(bad.parseFailureTotal).toBe(0);
  });

  it('returns empty structures for no rows', () => {
    const empty = summarizeFailures([], { now: NOW });
    expect(empty).toEqual({
      windowDays: 30,
      parseFailureTotal: 0,
      failOpenTotal: 0,
      byBoard: [],
      codes: [],
      timeline: [],
    });
  });
});
