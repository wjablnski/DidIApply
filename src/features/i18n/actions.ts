'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';

import { LOCALE_COOKIE, resolveLocale } from '@/lib/i18n';

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/**
 * Persist the user's locale choice (Spec 06). Raw input is funneled through
 * `resolveLocale`, so an unknown value can never be stored. Revalidates the
 * root layout so server components re-render under the new locale after the
 * client calls `router.refresh()`.
 */
export async function setLocale(next: string): Promise<void> {
  const locale = resolveLocale(next);
  const store = await cookies();

  store.set(LOCALE_COOKIE, locale, {
    path: '/',
    maxAge: ONE_YEAR_SECONDS,
    sameSite: 'lax',
  });

  revalidatePath('/', 'layout');
}
