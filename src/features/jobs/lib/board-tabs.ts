/**
 * The dashboard's two tabs — the board and the analytics panel.
 *
 * The active tab lives in the URL (`/dashboard?tab=analytics`) for the same
 * reason `/settings?tab=` does: a view a user can get to is a view they should
 * be able to link to, bookmark, and still be looking at after a reload. Before
 * this it was `useState`, so "look at this" was un-sendable and every refresh —
 * including the background `router.refresh()` — dropped the user back on the
 * board.
 *
 * That makes the value **untrusted input**, and this module is the whole guard:
 * an unknown, missing, repeated (`?tab=a&tab=b` arrives as an array) or hostile
 * value resolves to the default and **never throws**. Same posture as
 * `resolveSettingsTab` and `resolveTimeZone`.
 *
 * `board` is first, and therefore the fallback: it is the page's subject, and a
 * broken link should land on it rather than on a panel of statistics.
 */
export const BOARD_TABS = ['board', 'analytics'] as const;

export type BoardTab = (typeof BOARD_TABS)[number];

export const DEFAULT_BOARD_TAB: BoardTab = BOARD_TABS[0];

/** Narrow an untrusted query-string value to a tab, never throwing. */
export function resolveBoardTab(value: unknown): BoardTab {
  const raw = Array.isArray(value) ? value[0] : value;
  return BOARD_TABS.find((tab) => tab === raw) ?? DEFAULT_BOARD_TAB;
}

/**
 * The URL the tab strip should put in the address bar, preserving everything
 * else that is already there (`?job=` opens the detail dialog and must survive a
 * tab change).
 *
 * The **default tab drops the parameter entirely** rather than writing
 * `?tab=board`: the canonical dashboard URL is the bare one, and a user who
 * clicks back to the board should end up with the link they arrived with, not a
 * noisier equivalent of it.
 */
export function boardTabUrl(current: string, tab: BoardTab): string {
  const url = new URL(current, 'http://localhost');
  if (tab === DEFAULT_BOARD_TAB) url.searchParams.delete('tab');
  else url.searchParams.set('tab', tab);
  return `${url.pathname}${url.search}${url.hash}`;
}
