import type enMessages from '@/i18n/messages/en.json';
import type { Locale } from '@/lib/i18n';

/**
 * Type-safe i18n (Spec 06). Augments next-intl's `AppConfig` so:
 *  - `useLocale()` / locale params are the `Locale` union (`'pl' | 'en'`), and
 *  - every `t('...')` key is checked against the English catalog at compile time
 *    (a missing/typo'd key is a `typecheck` error). `en.json` is the key source
 *    of truth; the runtime parity test keeps `pl.json` in lockstep.
 */
declare module 'next-intl' {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof enMessages;
  }
}
