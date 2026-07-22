import { describe, expect, it } from 'vitest';

import { passwordFormMessages, type PasswordValues } from './password-feedback';
import { MIN_PASSWORD_LENGTH } from './schema';

const SAME_PASSWORD = 'To jest Twoje obecne hasło. Wybierz inne.';

function messages(
  values: PasswordValues,
  over: Partial<Parameters<typeof passwordFormMessages>[0]> = {},
) {
  return passwordFormMessages({ values, submitted: null, ...over });
}

describe('live checks', () => {
  it('says nothing about fields the user has not filled in yet', () => {
    expect(messages({ password: '', confirm: '' })).toEqual({
      password: undefined,
      confirm: undefined,
      form: undefined,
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

  it('clears the mismatch on the keystroke that makes the two agree', () => {
    expect(messages({ password: 'secret123', confirm: 'secret12' }).confirm).toEqual({
      source: 'live',
      key: 'reset.mismatch',
    });
    expect(messages({ password: 'secret123', confirm: 'secret123' }).confirm).toBeUndefined();
  });

  it('honours an explicit minimum length', () => {
    expect(messages({ password: 'abcd', confirm: '' }, { minLength: 4 }).password).toBeUndefined();
    expect(messages({ password: 'abcd', confirm: '' }, { minLength: 5 }).password).toEqual({
      source: 'live',
      key: 'passwordTooShort',
    });
  });

  it('returns keys for live messages, so nothing renders English out of logic', () => {
    const { password } = messages({ password: 'abc', confirm: '' });
    expect(password?.source).toBe('live');
    expect(password && 'key' in password && password.key).not.toContain(' ');
  });
});

describe('a server response describes the values that were submitted', () => {
  const submitted = { password: 'old-password', confirm: 'old-password' };

  it('shows a form error while the password is still the one that was rejected', () => {
    const result = passwordFormMessages({
      values: submitted,
      submitted,
      formError: SAME_PASSWORD,
    });
    expect(result.form).toBe(SAME_PASSWORD);
  });

  it('drops it as soon as the password changes — the bug this exists for', () => {
    const result = passwordFormMessages({
      values: { password: 'a-different-one', confirm: 'old-password' },
      submitted,
      formError: SAME_PASSWORD,
    });
    expect(result.form).toBeUndefined();
  });

  it('brings it back if the user retypes the rejected password', () => {
    // Not a quirk: "that is your current password" is true again the moment the
    // value is that password again. A one-way `touched` flag gets this wrong.
    const result = passwordFormMessages({
      values: submitted,
      submitted,
      formError: SAME_PASSWORD,
    });
    expect(result.form).toBe(SAME_PASSWORD);
  });

  it('ignores the confirmation field when deciding about a form error', () => {
    // `same_password` is about the password that was sent. Retyping the
    // confirmation does not make the answer any less true.
    const result = passwordFormMessages({
      values: { password: 'old-password', confirm: '' },
      submitted,
      formError: SAME_PASSWORD,
    });
    expect(result.form).toBe(SAME_PASSWORD);
  });

  it('drops a field error per field, not for the whole form', () => {
    // Password edited since the submit, confirmation untouched — and the two
    // agree, so no live check fires and the server's word is what is left.
    const result = passwordFormMessages({
      values: { password: 'shared-value', confirm: 'shared-value' },
      submitted: { password: 'was-rejected', confirm: 'shared-value' },
      serverErrors: { password: 'Za krótkie.', confirm: 'Nie zgadzają się.' },
    });
    expect(result.password).toBeUndefined();
    expect(result.confirm).toEqual({ source: 'server', text: 'Nie zgadzają się.' });
  });

  it('still reports a second submit, which a one-way flag could not', () => {
    // The first submit is corrected, the correction is submitted, and it fails
    // too. A `touched` flag is already spent by then and shows nothing.
    const second = { password: 'second-try', confirm: 'second-try' };
    const result = passwordFormMessages({
      values: second,
      submitted: second,
      formError: SAME_PASSWORD,
    });
    expect(result.form).toBe(SAME_PASSWORD);
  });

  it('does not flash a corrected rejection back on the next submit', () => {
    // The reported bug. The password was rejected as the current one, the user
    // typed a new one (which cleared it), then hit submit. The snapshot advances
    // to the new value at once, but `state.error` still holds the old rejection
    // until the round trip lands — so without the pending gate the old message
    // "matches" the new snapshot and flashes back before the server has answered.
    const next = { password: 'a-brand-new-one', confirm: 'a-brand-new-one' };
    const result = passwordFormMessages({
      values: next,
      submitted: next,
      formError: SAME_PASSWORD,
      pending: true,
    });
    expect(result.form).toBeUndefined();
  });

  it('holds a still-relevant field error while the next submit is in flight', () => {
    // Even an error the value still matches waits for its own submission to
    // settle — the one on screen belongs to a submission already superseded.
    const submitted = { password: 'short', confirm: 'short' };
    const result = passwordFormMessages({
      values: submitted,
      submitted,
      serverErrors: { confirm: 'Nie zgadzają się.' },
      pending: true,
    });
    expect(result.confirm).toBeUndefined();
  });

  it('speaks for a form that has not been submitted from this page', () => {
    // The no-JS path: the form posts, comes back with empty inputs, and the
    // server response is the only feedback there is.
    const result = passwordFormMessages({
      values: { password: '', confirm: '' },
      submitted: null,
      serverErrors: { password: 'Za krótkie.', confirm: 'Nie zgadzają się.' },
      formError: SAME_PASSWORD,
    });
    expect(result.password).toEqual({ source: 'server', text: 'Za krótkie.' });
    expect(result.confirm).toEqual({ source: 'server', text: 'Nie zgadzają się.' });
    expect(result.form).toBe(SAME_PASSWORD);
  });

  it('never lets a server message outrank a live check on the same field', () => {
    const result = passwordFormMessages({
      values: { password: 'abc', confirm: '' },
      submitted: null,
      serverErrors: { password: 'Coś zupełnie innego.' },
    });
    expect(result.password).toEqual({ source: 'live', key: 'passwordTooShort' });
  });
});
