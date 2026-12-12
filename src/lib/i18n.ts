/**
 * Internationalization core (Spec 06).
 *
 * This module holds the ONLY branching i18n logic in the app: the supported
 * locale set and locale resolution. Everything else (the next-intl request
 * config, the Server Action, the switcher) funnels raw input — cookie values,
 * form values — through `resolveLocale`, so an unknown locale can never reach
 * next-intl. Kept pure and dependency-free so it is fully unit-tested and holds
 * the 85% coverage gate.
 */

/** Supported locales. English is the default (Phase 36); add a locale by extending this tuple. */
export const locales = ['pl', 'en'] as const;

export type Locale = (typeof locales)[number];

/** Default locale — unknown/absent locale resolves here. */
export const defaultLocale: Locale = 'en';

/** Cookie that persists the user's locale choice (also read by `next-intl`). */
export const LOCALE_COOKIE = 'NEXT_LOCALE';

/** Type guard: is `value` one of the supported locales? */
export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (locales as readonly string[]).includes(value);
}

/** Resolve arbitrary input (cookie/form value) to a supported locale, defaulting to `en`. */
export function resolveLocale(value: string | undefined | null): Locale {
  return isLocale(value) ? value : defaultLocale;
}

/**
 * Flatten a (possibly nested) message catalog into sorted, dot-delimited keys.
 * Used to assert catalog parity across locales (every key exists in each file).
 */
export function messageKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      keys.push(...messageKeys(value as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}
