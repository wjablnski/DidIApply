import { describe, expect, it, vi } from 'vitest';

import { fetchAllPages, MAX_PAGES, PAGE_SIZE } from './paging';

/**
 * A fake table of `total` rows that answers `[from, to]` slices and records every
 * range it was asked for — the ranges are half the assertion, because a paging
 * bug that still returns the right rows (overlapping windows, a skipped offset)
 * would pass a length-only check.
 */
function table(total: number) {
  const rows = Array.from({ length: total }, (_, i) => i);
  const calls: Array<[number, number]> = [];
  return {
    calls,
    fetchPage: async (from: number, to: number) => {
      calls.push([from, to]);
      return rows.slice(from, to + 1);
    },
  };
}

describe('fetchAllPages', () => {
  it('returns everything when the first page is short', async () => {
    const { fetchPage, calls } = table(7);
    await expect(fetchAllPages(fetchPage, { pageSize: 10 })).resolves.toHaveLength(7);
    expect(calls).toEqual([[0, 9]]);
  });

  it('returns an empty array without a second request', async () => {
    const { fetchPage, calls } = table(0);
    await expect(fetchAllPages(fetchPage, { pageSize: 10 })).resolves.toEqual([]);
    expect(calls).toEqual([[0, 9]]);
  });

  it('follows full pages until a short one, preserving order', async () => {
    const { fetchPage, calls } = table(25);
    const rows = await fetchAllPages(fetchPage, { pageSize: 10 });
    expect(rows).toEqual(Array.from({ length: 25 }, (_, i) => i));
    expect(calls).toEqual([
      [0, 9],
      [10, 19],
      [20, 29],
    ]);
  });

  it('costs one extra empty request on an exact multiple of the page size', async () => {
    // The case a naive `while (rows.length)` loop gets wrong in the other
    // direction: a full last page is indistinguishable from a truncated one, so
    // the only honest terminator is a page that comes back short.
    const { fetchPage, calls } = table(20);
    await expect(fetchAllPages(fetchPage, { pageSize: 10 })).resolves.toHaveLength(20);
    expect(calls).toHaveLength(3);
    expect(calls[2]).toEqual([20, 29]);
  });

  it('crosses the 1 000-row PostgREST cap that the unpaged read stopped at', async () => {
    const { fetchPage } = table(1500);
    await expect(fetchAllPages(fetchPage)).resolves.toHaveLength(1500);
  });

  it('stops at maxPages and reports the overflow', async () => {
    // A page that never comes back short: the stop is the only thing between this
    // and an endless request.
    const onOverflow = vi.fn();
    const fetchPage = async (from: number) => Array.from({ length: 10 }, (_, i) => from + i);
    const rows = await fetchAllPages(fetchPage, { pageSize: 10, maxPages: 3, onOverflow });
    expect(rows).toHaveLength(30);
    expect(onOverflow).toHaveBeenCalledWith(30, 3);
  });

  it('does not report an overflow on a read that terminated normally', async () => {
    const onOverflow = vi.fn();
    const { fetchPage } = table(15);
    await fetchAllPages(fetchPage, { pageSize: 10, maxPages: 3, onOverflow });
    expect(onOverflow).not.toHaveBeenCalled();
  });

  it('warns on the console by default rather than failing the request', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchPage = async () => [1, 2];
    await expect(fetchAllPages(fetchPage, { pageSize: 2, maxPages: 2 })).resolves.toHaveLength(4);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('keeps the page size at PostgREST’s own ceiling', () => {
    expect(PAGE_SIZE).toBe(1000);
    // 50 000 jobs — a stop, not a product limit (Spec 23 §3.4).
    expect(MAX_PAGES * PAGE_SIZE).toBeGreaterThanOrEqual(50_000);
  });
});
