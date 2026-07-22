import { describe, expect, it } from 'vitest';

import { MIN_PASSWORD_LENGTH, NewPasswordInput, ResetRequestInput, authErrorMessageKey } from './schema';

describe('ResetRequestInput', () => {
  it('accepts a well-formed address', () => {
    expect(ResetRequestInput.safeParse({ email: 'a@b.co' }).success).toBe(true);
  });

  it('rejects a malformed one — a form error, not an account signal', () => {
    expect(ResetRequestInput.safeParse({ email: 'not-an-email' }).success).toBe(false);
  });
});

describe('NewPasswordInput', () => {
  const ok = 'x'.repeat(MIN_PASSWORD_LENGTH);

  it('accepts a long-enough password entered twice', () => {
    expect(NewPasswordInput.safeParse({ password: ok, confirm: ok }).success).toBe(true);
  });

  it('reuses the sign-up minimum rather than inventing a second one', () => {
    const short = 'x'.repeat(MIN_PASSWORD_LENGTH - 1);
    expect(NewPasswordInput.safeParse({ password: short, confirm: short }).success).toBe(false);
  });

  it('rejects a mismatch, and blames the confirmation field', () => {
    const parsed = NewPasswordInput.safeParse({ password: ok, confirm: `${ok}y` });
    expect(parsed.success).toBe(false);
    expect(parsed.success === false && parsed.error.issues[0].path).toEqual(['confirm']);
  });
});

describe('authErrorMessageKey — recovery codes', () => {
  it('maps Supabase reusing the current password to its own message', () => {
    // Otherwise the user gets a generic failure for something they can fix.
    expect(authErrorMessageKey('same_password')).toBe('reset.samePassword');
  });

  it('still falls back generically for anything unmapped', () => {
    expect(authErrorMessageKey('some_new_code')).toBe('errorGeneric');
  });
});
