import { describe, expect, it } from 'vitest';

import {
  AUTH_ERROR_MESSAGE_KEYS,
  AuthIntent,
  LoginInput,
  OAuthProvider,
  authErrorMessageKey,
} from './schema';

describe('LoginInput', () => {
  it('accepts a valid email and password', () => {
    const parsed = LoginInput.parse({ email: 'a@b.com', password: 'secret6' });
    expect(parsed.email).toBe('a@b.com');
  });

  it('rejects an invalid email', () => {
    expect(LoginInput.safeParse({ email: 'nope', password: 'secret6' }).success).toBe(false);
  });

  it('rejects a short password', () => {
    expect(LoginInput.safeParse({ email: 'a@b.com', password: '123' }).success).toBe(false);
  });
});

describe('LoginInput field errors', () => {
  it('reports the failing field, so the UI can place the message', () => {
    const result = LoginInput.safeParse({ email: 'nope', password: '123' });
    const fieldErrors = result.success ? {} : result.error.flatten().fieldErrors;
    expect(Object.keys(fieldErrors).sort()).toEqual(['email', 'password']);
  });
});

describe('authErrorMessageKey', () => {
  it('maps known Supabase codes onto catalog keys', () => {
    expect(authErrorMessageKey('invalid_credentials')).toBe('errorInvalidCredentials');
    expect(authErrorMessageKey('user_already_exists')).toBe('errorUserExists');
    expect(authErrorMessageKey('email_exists')).toBe('errorUserExists');
    expect(authErrorMessageKey('weak_password')).toBe('errorWeakPassword');
    expect(authErrorMessageKey('over_email_send_rate_limit')).toBe('errorRateLimited');
  });

  it('falls back to a generic key for unknown or missing codes', () => {
    // The point of the fallback: never leak Supabase's English prose into a
    // Polish UI just because a new code appeared.
    expect(authErrorMessageKey('some_future_code')).toBe('errorGeneric');
    expect(authErrorMessageKey(undefined)).toBe('errorGeneric');
    expect(authErrorMessageKey('')).toBe('errorGeneric');
  });

  it('every mapped key exists in the message catalogs', async () => {
    const pl = (await import('@/i18n/messages/pl.json')).default;
    const en = (await import('@/i18n/messages/en.json')).default;
    const keys = [...new Set<string>([...Object.values(AUTH_ERROR_MESSAGE_KEYS), 'errorGeneric'])];
    for (const key of keys) {
      expect(pl.auth, `pl.auth.${key}`).toHaveProperty(key);
      expect(en.auth, `en.auth.${key}`).toHaveProperty(key);
    }
  });
});

describe('AuthIntent', () => {
  it('accepts signin and signup', () => {
    expect(AuthIntent.parse('signin')).toBe('signin');
    expect(AuthIntent.parse('signup')).toBe('signup');
  });

  it('rejects other intents', () => {
    expect(AuthIntent.safeParse('delete').success).toBe(false);
  });
});

describe('OAuthProvider', () => {
  it('accepts google and github', () => {
    expect(OAuthProvider.parse('google')).toBe('google');
    expect(OAuthProvider.parse('github')).toBe('github');
  });

  it('rejects facebook and other values — Spec 31 §6 sequences it behind Meta App Review', () => {
    expect(OAuthProvider.safeParse('facebook').success).toBe(false);
    expect(OAuthProvider.safeParse('twitter').success).toBe(false);
    expect(OAuthProvider.safeParse('').success).toBe(false);
  });
});
