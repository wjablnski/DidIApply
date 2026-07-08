import { z } from 'zod';

/** Credentials for email/password sign-in and sign-up. */
export const LoginInput = z.object({
  email: z.email(),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
});
export type LoginInput = z.infer<typeof LoginInput>;

export const AuthIntent = z.enum(['signin', 'signup']);
export type AuthIntent = z.infer<typeof AuthIntent>;
