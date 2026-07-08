import { describe, expect, it } from 'vitest';

import { AuthIntent, LoginInput } from './schema';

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

describe('AuthIntent', () => {
  it('accepts signin and signup', () => {
    expect(AuthIntent.parse('signin')).toBe('signin');
    expect(AuthIntent.parse('signup')).toBe('signup');
  });

  it('rejects other intents', () => {
    expect(AuthIntent.safeParse('delete').success).toBe(false);
  });
});
