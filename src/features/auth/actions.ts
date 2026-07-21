'use server';

import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { AuthIntent, LoginInput, authErrorMessageKey } from './schema';

export interface AuthFieldErrors {
  email?: string;
  password?: string;
}

export interface AuthActionState {
  error?: string;
  message?: string;
  /** Per-field validation messages, already localized. */
  fieldErrors?: AuthFieldErrors;
}

/**
 * Handles both sign-in and sign-up from the login form, discriminated by the
 * `intent` field on the submitting button. Pure validation lives in
 * `./schema` (unit-tested); this action wires it to Supabase Auth.
 *
 * Every message this returns is **already translated**. Supabase speaks English
 * only, so its `error.message` is never surfaced — failures are mapped through
 * `authErrorMessageKey` (by stable error *code*) into the shared catalogs.
 */
export async function authenticate(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const t = await getTranslations('auth');
  const intent = AuthIntent.catch('signin').parse(formData.get('intent'));

  const parsed = LoginInput.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });
  if (!parsed.success) {
    // Translate by field rather than forwarding Zod's own (English) messages.
    const { email, password } = parsed.error.flatten().fieldErrors;
    return {
      fieldErrors: {
        ...(email ? { email: t('emailInvalid') } : {}),
        ...(password ? { password: t('passwordTooShort') } : {}),
      },
    };
  }

  const supabase = await createSupabaseServerClient();

  if (intent === 'signup') {
    const { error } = await supabase.auth.signUp(parsed.data);
    if (error) return { error: t(authErrorMessageKey(error.code)) };
    return { message: t('signupCheckEmail') };
  }

  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: t(authErrorMessageKey(error.code)) };

  redirect('/dashboard');
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect('/login');
}
