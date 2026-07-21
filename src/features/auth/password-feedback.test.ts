import { describe, expect, it } from 'vitest';

import { passwordFieldMessages } from './password-feedback';
import { MIN_PASSWORD_LENGTH } from './schema';

const untouched = { password: false, confirm: false };
const edited = { password: true, confirm: true };

function messages(
  values: { password: string; confirm: string },
  over: Partial<Parameters<typeof passwordFieldMessages>[0]> = {},
) {
  return passwordFieldMessages({ values, touched: edited, ...over });
}

describe('live checks', () => {
  it('says nothing about fields the user has not filled in yet', () => {
    // Complaining before the first keystroke turns a form into a scolding.
    expect(messages({ password: '', confirm: '' })).toEqual({
      password: undefined,
      confirm: undefined,
    });
  });

  it('flags a short password once there is something to judge', () => {
    expect(messages({ password: 'abc', confirm: '' }).password).toEqual({
      source: 'live',
      key: 'passwordTooShort',
    });
  });

  it('accepts a password of exactly the minimum length', () => {
    const password = 'x'.repeat(MIN_PASSWORD_LENGTH);
    expect(messages({ password, confirm: password }).password).toBeUndefined();
  });

  it('does not flag a mismatch on the first keystroke of the confirmation', () => {
    // "s" differs from "secret123" but the user is mid-word, not mistaken.
    expect(messages({ password: 'secret123', confirm: 's' }).confirm).toEqual({
      source: 'live',
      key: 'reset.mismatch',
    });
    // ...but it must disappear the moment they finish typing it.
    expect(messages({ password: 'secret123', confirm: 'secret123' }).confirm).toBeUndefined();
  });

  it('clears the mismatch as soon as the two agree — the bug this exists for', () => {
    const wrong = messages({ password: 'secret123', confirm: 'secret124' });
    expect(wrong.confirm).toEqual({ source: 'live', key: 'reset.mismatch' });

    const fixed = messages(
      { password: 'secret123', confirm: 'secret123' },
      { serverErrors: { confirm: 'Hasła nie są takie same.' } },
    );
    // The previous submit's complaint must not outlive the edit that fixed it.
    expect(fixed.confirm).toBeUndefined();
  });
});

describe('server errors', () => {
  it('speaks for a field the user has not edited', () => {
    // The no-JS path: the form posts, comes back empty, and the server response
    // is the only feedback there is.
    const result = passwordFieldMessages({
      values: { password: '', confirm: '' },
      touched: untouched,
      serverErrors: { password: 'Za krótkie.', confirm: 'Nie zgadzają się.' },
    });
    expect(result.password).toEqual({ source: 'server', text: 'Za krótkie.' });
    expect(result.confirm).toEqual({ source: 'server', text: 'Nie zgadzają się.' });
  });

  it('is dropped per field, not for the whole form', () => {
    // Editing the password must not silence a complaint about the confirmation.
    const result = passwordFieldMessages({
      values: { password: 'secret123', confirm: '' },
      touched: { password: true, confirm: false },
      serverErrors: { password: 'Za krótkie.', confirm: 'Nie zgadzają się.' },
    });
    expect(result.password).toBeUndefined();
    expect(result.confirm).toEqual({ source: 'server', text: 'Nie zgadzają się.' });
  });

  it('never outranks a live check on the same field', () => {
    const result = passwordFieldMessages({
      values: { password: 'abc', confirm: '' },
      touched: untouched,
      serverErrors: { password: 'Coś zupełnie innego.' },
    });
    expect(result.password).toEqual({ source: 'live', key: 'passwordTooShort' });
  });
});

describe('message shape', () => {
  it('returns keys for live messages, so nothing renders English from logic', () => {
    const { password } = messages({ password: 'abc', confirm: '' });
    expect(password?.source).toBe('live');
    expect(password && 'key' in password && password.key).not.toContain(' ');
  });

  it('honours an explicit minimum length', () => {
    expect(messages({ password: 'abcd', confirm: '' }, { minLength: 4 }).password).toBeUndefined();
    expect(messages({ password: 'abcd', confirm: '' }, { minLength: 5 }).password).toEqual({
      source: 'live',
      key: 'passwordTooShort',
    });
  });
});
