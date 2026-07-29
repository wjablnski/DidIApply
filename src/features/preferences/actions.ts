'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';

import { resolveTimeZone, TIMEZONE_COOKIE } from '@/lib/timezone';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { WeeklyTarget } from './schema';

/**
 * Preference Server Actions (Spec 24 §2, §4) — the viewer's time zone and the
 * weekly application target.
 *
 * Both are thin glue over a gated pure module: the judgement about what a usable
 * zone is lives in `lib/timezone.ts`, and what a usable target is lives in
 * `./schema.ts`. Neither decision is re-made here.
 */

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/**
 * Persist the viewer's time zone (Spec 24 §2).
 *
 * The value arrives from the browser and is funneled through `resolveTimeZone`,
 * so a zone this runtime cannot format in never reaches the cookie — and the
 * next server render, which reads the same cookie, cannot be made to throw by
 * one that was hand-edited afterwards either (§2.1 validates on read as well).
 *
 * Revalidates the root layout so the server re-renders every day-bucketed figure
 * under the corrected zone.
 */
export async function setTimeZone(next: string): Promise<void> {
  const timeZone = resolveTimeZone(next);
  const store = await cookies();

  store.set(TIMEZONE_COOKIE, timeZone, {
    path: '/',
    maxAge: ONE_YEAR_SECONDS,
    sameSite: 'lax',
  });

  revalidatePath('/', 'layout');
}

export interface WeeklyTargetState {
  error?: string;
  saved?: boolean;
}

/**
 * Set or clear the weekly application target (Spec 24 §4).
 *
 * Written through the user's **own** client, so `users_self_update`
 * (`id = auth.uid()`) is the boundary — the row updated is the session's row
 * because RLS will not let it be anything else. An empty submission stores
 * `null`, which is "no target": setting a goal has to be undoable, and the
 * product never invents one.
 */
export async function setWeeklyTarget(
  _prev: WeeklyTargetState,
  formData: FormData,
): Promise<WeeklyTargetState> {
  const t = await getTranslations('settings');
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: t('target.error') };

  const raw = String(formData.get('target') ?? '').trim();
  const parsed = WeeklyTarget.safeParse(raw === '' ? null : Number(raw));
  if (!parsed.success) return { error: t('target.invalid') };

  const { error } = await supabase
    .from('users')
    .update({ weekly_application_target: parsed.data })
    .eq('id', user.id);
  if (error) return { error: t('target.error') };

  revalidatePath('/dashboard');
  revalidatePath('/settings');
  return { saved: true };
}
