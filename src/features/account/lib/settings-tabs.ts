/**
 * The `/settings` tab set (Spec 19 §6.1).
 *
 * The tab lives in the URL (`/settings?tab=account`), so it is linkable,
 * bookmarkable and survives a reload — and the page therefore has to read a
 * value **the visitor controls**. Everything here is that one guard: an
 * unknown, missing, duplicated (`?tab=a&tab=b` arrives as an array) or hostile
 * value resolves to the first tab rather than rendering an empty page or
 * throwing.
 *
 * `preferences` is deliberately first, and `account` deliberately last: the
 * order is *how I work → my data → the irreversible thing*, so nobody lands on
 * the delete panel by following a broken link.
 */
export const SETTINGS_TABS = ['preferences', 'data', 'account'] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number];

export const DEFAULT_SETTINGS_TAB: SettingsTab = SETTINGS_TABS[0];

/** Narrow an untrusted query-string value to a tab, never throwing. */
export function resolveSettingsTab(value: unknown): SettingsTab {
  // `searchParams` gives `string | string[] | undefined`. A repeated key is a
  // hand-written URL, not a state we have to honour — take the first entry and
  // let the same allowlist decide.
  const raw = Array.isArray(value) ? value[0] : value;
  return SETTINGS_TABS.find((tab) => tab === raw) ?? DEFAULT_SETTINGS_TAB;
}
