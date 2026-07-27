'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { clientIpFrom } from '@/features/security/client-ip';
import { POLICIES, subjectForEmail, subjectForIp } from '@/features/security/policies';
import { enforceAll } from '@/features/security/rate-limit';
import { supabaseRateLimitStore } from '@/features/security/store';
import { recordRateLimitFailOpen } from '@/features/observability/record-failure';
import { NewPasswordInput, ResetRequestInput, authErrorMessageKey } from './schema';
import {
  resetResponseFor,
  type NewPasswordState,
  type ResetRequestState,
} from './reset-response';

/**
 * Password recovery (Spec 12).
 *
 * Every message returned here is **already translated**: Supabase speaks English
 * only, so its `error.message` never reaches the UI — failures map by stable
 * error *code* into the shared catalogs, exactly as sign-in already does.
 */

/**
 * Step 1: ask for a reset link.
 *
 * **The response is identical whether or not the address has an account** — same
 * message, same shape, no early return. A form that says "no account with that
 * email" is a free account-existence oracle: an attacker harvests valid addresses
 * and moves on to credential stuffing against a far smaller haystack. Sign-in
 * already returns one message for every rate-limit policy for exactly this
 * reason, and recovery must not undo it.
 *
 * That includes the **rate-limited** case: if being throttled looked different
 * from succeeding, the limiter would become the oracle this is closing.
 */
export async function requestPasswordReset(
  _prev: ResetRequestState,
  formData: FormData,
): Promise<ResetRequestState> {
  const t = await getTranslations('auth');
  const parsed = ResetRequestInput.safeParse({ email: formData.get('email') });

  // A malformed address is a *form* error, not an account signal — it says
  // nothing about whether an account exists, so it is safe to report.
  if (!parsed.success) return { fieldErrors: { email: t('emailInvalid') } };

  const message = t('reset.sent');

  // Recovery spends Supabase's email quota on every call, so it is a cost surface
  // as well as an auth one: limited by IP *and* by hashed email, because an IP
  // limit alone is defeated by a botnet and an email limit alone by iterating
  // addresses (Spec 09 §5).
  const gate = await enforceAll(
    [
      { policy: POLICIES.authIp, subject: subjectForIp(clientIpFrom(await headers())) },
      { policy: POLICIES.passwordResetEmail, subject: subjectForEmail(parsed.data.email) },
    ],
    supabaseRateLimitStore,
    (policyName) => void recordRateLimitFailOpen(policyName),
  );
  if (!gate.allowed) return resetResponseFor('rate_limited', message);

  // `resetPasswordForEmail` THROWS on a transport failure rather than returning
  // `{ error }` — an unreachable Supabase turns this action into a 500 and the
  // user gets an error page instead of the neutral confirmation. That is both a
  // broken flow during an outage and an oracle in the opposite direction, so the
  // call is wrapped and every outcome funnels into the same response.
  let outcome: 'sent' | 'transport_failed' = 'sent';
  try {
    const supabase = await createSupabaseServerClient();
    const origin = (await headers()).get('origin') ?? '';
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${origin}/auth/callback?next=/reset-password/confirm`,
    });
    if (error) outcome = 'transport_failed';
  } catch {
    outcome = 'transport_failed';
  }

  // The outcome is named but not revealed. Supabase already reports success for
  // an unknown address; a transport failure must not change what the user sees
  // either, because the difference would be measurable.
  return resetResponseFor(outcome, message);
}

/**
 * Step 2: set the new password.
 *
 * The user arrives already authenticated — a recovery link establishes a session
 * *before* the password is set. That is why `/reset-password/confirm` is exempt
 * from the signed-in redirect (see `lib/supabase/middleware.ts`); without the
 * exemption they are bounced to the dashboard and the reset silently does nothing.
 */
export async function setNewPassword(
  _prev: NewPasswordState,
  formData: FormData,
): Promise<NewPasswordState> {
  const t = await getTranslations('auth');
  const parsed = NewPasswordInput.safeParse({
    password: formData.get('password'),
    confirm: formData.get('confirm'),
  });

  if (!parsed.success) {
    const { password, confirm } = parsed.error.flatten().fieldErrors;
    return {
      fieldErrors: {
        ...(password ? { password: t('passwordTooShort') } : {}),
        ...(confirm ? { confirm: t('reset.mismatch') } : {}),
      },
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // No recovery session means the link expired, was already used, or the page was
  // opened directly. Say that, rather than failing with a Supabase error.
  if (!user) return { error: t('reset.linkExpired') };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: t(authErrorMessageKey(error.code)) };

  redirect('/dashboard');
}
