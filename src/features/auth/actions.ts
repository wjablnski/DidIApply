'use server';

import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { AuthIntent, LoginInput } from './schema';

export interface AuthActionState {
  error?: string;
  message?: string;
}

/**
 * Handles both sign-in and sign-up from the login form, discriminated by the
 * `intent` field on the submitting button. Pure validation lives in
 * `./schema` (unit-tested); this action wires it to Supabase Auth.
 */
export async function authenticate(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const intent = AuthIntent.catch('signin').parse(formData.get('intent'));

  const parsed = LoginInput.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });
  if (!parsed.success) {
    return { error: 'Enter a valid email and a password of at least 6 characters.' };
  }

  const supabase = await createSupabaseServerClient();

  if (intent === 'signup') {
    const { error } = await supabase.auth.signUp(parsed.data);
    if (error) return { error: error.message };
    return { message: 'Account created. Check your email to confirm, then sign in.' };
  }

  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: error.message };

  redirect('/dashboard');
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect('/login');
}
