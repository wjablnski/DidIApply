import { z } from 'zod';

/**
 * Credentials for email/password sign-in and sign-up.
 *
 * **Nothing in this file reaches the UI.** The Server Action maps failures onto
 * the i18n catalogs by field, so a user never sees an untranslated string — see
 * `./actions`.
 */
export const MIN_PASSWORD_LENGTH = 6;

export const LoginInput = z.object({
  email: z.email(),
  password: z.string().min(MIN_PASSWORD_LENGTH),
});
export type LoginInput = z.infer<typeof LoginInput>;

export const AuthIntent = z.enum(['signin', 'signup']);
export type AuthIntent = z.infer<typeof AuthIntent>;

/**
 * Supabase auth failures we can explain in the user's own language.
 *
 * Keyed by `AuthError.code`, which is a stable API contract — matching on
 * `error.message` would mean pattern-matching English prose that Supabase is
 * free to reword. Anything unmapped falls back to a generic localized message
 * rather than leaking that English prose into a Polish UI.
 */
export const AUTH_ERROR_MESSAGE_KEYS = {
  invalid_credentials: 'errorInvalidCredentials',
  email_not_confirmed: 'errorEmailNotConfirmed',
  user_already_exists: 'errorUserExists',
  email_exists: 'errorUserExists',
  weak_password: 'errorWeakPassword',
  over_request_rate_limit: 'errorRateLimited',
  over_email_send_rate_limit: 'errorRateLimited',
} as const;

export type AuthErrorMessageKey =
  | (typeof AUTH_ERROR_MESSAGE_KEYS)[keyof typeof AUTH_ERROR_MESSAGE_KEYS]
  | 'errorGeneric';

/** Translation key for a Supabase auth error code; generic fallback when unknown. */
export function authErrorMessageKey(code: string | undefined): AuthErrorMessageKey {
  if (!code) return 'errorGeneric';
  return AUTH_ERROR_MESSAGE_KEYS[code as keyof typeof AUTH_ERROR_MESSAGE_KEYS] ?? 'errorGeneric';
}
