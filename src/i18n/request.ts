import { cookies } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';

import { LOCALE_COOKIE, resolveLocale } from '@/lib/i18n';

/**
 * next-intl request config (cookie-based, no i18n routing — Spec 06).
 *
 * Infrastructure glue only: read the persisted locale from the `NEXT_LOCALE`
 * cookie, resolve it to a supported locale (the branching logic lives in
 * `@/lib/i18n`, unit-tested), and load that locale's message catalog. Excluded
 * from the coverage gate like the other thin runtime wrappers; exercised by the
 * build and Playwright e2e.
 */
export default getRequestConfig(async () => {
  const store = await cookies();
  const locale = resolveLocale(store.get(LOCALE_COOKIE)?.value);
  const messages = (await import(`./messages/${locale}.json`)).default;

  return { locale, messages };
});
