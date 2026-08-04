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

/** Step 1 of recovery: just the address. */
export const ResetRequestInput = z.object({ email: z.email() });
export type ResetRequestInput = z.infer<typeof ResetRequestInput>;

/**
 * Step 2 of recovery: the new password, twice.
 *
 * Reuses `MIN_PASSWORD_LENGTH` rather than inventing a second rule — two
 * different minimums in one product is the kind of drift that only surfaces as a
 * support ticket. The confirmation field catches a typo the user cannot see and
 * is about to depend on.
 */
export const NewPasswordInput = z
  .object({
    password: z.string().min(MIN_PASSWORD_LENGTH),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    message: 'passwords must match',
    path: ['confirm'],
  });
export type NewPasswordInput = z.infer<typeof NewPasswordInput>;

export const AuthIntent = z.enum(['signin', 'signup']);
export type AuthIntent = z.infer<typeof AuthIntent>;

/**
 * Identity providers offered on the sign-in page (Spec 31). Facebook is
 * deliberately absent — §6 sequences it last behind Meta App Review, which is
 * an external, non-automatable dependency the rest of the phase does not wait on.
 */
export const OAuthProvider = z.enum(['google', 'github']);
export type OAuthProvider = z.infer<typeof OAuthProvider>;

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
  same_password: 'reset.samePassword',
} as const;

export type AuthErrorMessageKey =
  | (typeof AUTH_ERROR_MESSAGE_KEYS)[keyof typeof AUTH_ERROR_MESSAGE_KEYS]
  | 'errorGeneric';

/** Translation key for a Supabase auth error code; generic fallback when unknown. */
export function authErrorMessageKey(code: string | undefined): AuthErrorMessageKey {
  if (!code) return 'errorGeneric';
  return AUTH_ERROR_MESSAGE_KEYS[code as keyof typeof AUTH_ERROR_MESSAGE_KEYS] ?? 'errorGeneric';
}
