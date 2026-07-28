/**
 * Read every row of a board query, one PostgREST page at a time (Spec 23 §3.4).
 *
 * A plain `select()` is capped by PostgREST at 1 000 rows and says nothing about
 * it — the response is a valid, complete-looking array that is simply missing the
 * rest. On the board that is not a slow page, it is a **wrong** one: cards vanish
 * from columns, the funnel undercounts, and the response rate is computed over a
 * subset. So the read pages until a page comes back short.
 *
 * Pure: the caller supplies the page fetcher, so this module imports no Supabase
 * and the paging rule is asserted directly rather than through a live query.
 */

/** PostgREST's own default ceiling — a smaller page is just more round trips. */
export const PAGE_SIZE = 1000;

/**
 * The stop that keeps a misbehaving backend from spinning a request forever.
 *
 * **Not a product limit** — 50 pages is 50 000 jobs, which no real board reaches.
 * Hitting it means a page kept coming back full when it should not have, which is
 * a bug, and it is reported the way the fail-open limiter reports its outage:
 * loudly in the log, without failing the user's request.
 */
export const MAX_PAGES = 50;

/** Fetch one inclusive `[from, to]` slice, in a stable order. */
export type FetchPage<T> = (from: number, to: number) => Promise<T[]>;

export interface PagingOptions {
  pageSize?: number;
  maxPages?: number;
  /** Called if `maxPages` is exhausted with pages still coming back full. */
  onOverflow?: (rowsRead: number, pagesRead: number) => void;
}

function warnOverflow(rowsRead: number, pagesRead: number) {
  console.warn(
    `[paging] stopped after ${pagesRead} pages (${rowsRead} rows) with more still available`,
  );
}

/**
 * Page through `fetchPage` until a page comes back shorter than `pageSize`.
 *
 * Serial by necessity: the offset of page *n+1* is only known once page *n* has
 * been counted. Callers still run two of these in parallel with each other — the
 * jobs read and the event read are independent.
 *
 * A short page is the terminator, so an exact multiple of `pageSize` costs one
 * extra, empty request. That is the price of knowing the read is complete.
 */
export async function fetchAllPages<T>(
  fetchPage: FetchPage<T>,
  { pageSize = PAGE_SIZE, maxPages = MAX_PAGES, onOverflow = warnOverflow }: PagingOptions = {},
): Promise<T[]> {
  const all: T[] = [];
  for (let page = 0; page < maxPages; page += 1) {
    const from = page * pageSize;
    const rows = await fetchPage(from, from + pageSize - 1);
    all.push(...rows);
    if (rows.length < pageSize) return all;
  }
  onOverflow(all.length, maxPages);
  return all;
}
