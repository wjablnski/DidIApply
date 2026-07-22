/**
 * Which messages the new-password form is currently showing (Spec 12 §3).
 *
 * Pure, because the interesting part is not *what* the messages say but **when a
 * message stops being true**. Two versions of this form got that wrong in the
 * same way: a complaint produced by one submit outlived the edit that fixed it,
 * so correcting the mistake left the error on screen — the opposite of what live
 * validation is for.
 *
 * The rule: **a server response describes the values that were submitted.** Once
 * a value differs from that snapshot the response no longer describes it, and the
 * message goes. Live checks own whatever the user is typing right now.
 *
 * Modelling it as a snapshot rather than a "touched" flag matters in both
 * directions. A flag can only suppress a message once, so the *second* submit's
 * error would never appear. And a snapshot correctly brings the message **back**
 * if the user retypes the rejected password — "that is your current password" is
 * true again the moment the value is that password again.
 *
 * One extra beat: a response describes a submission that has **finished**. The
 * snapshot advances the instant the form is submitted, but the response it should
 * be paired with does not arrive until the round trip completes. In that window
 * `state` still holds the *previous* answer while the snapshot already points at
 * the in-flight values — so a rejection the user has since corrected would suddenly
 * "match" again and flash back. `pending` holds every server-derived message until
 * the submission it belongs to settles.
 */

import { MIN_PASSWORD_LENGTH } from './schema';

/** Catalog keys under `auth.*`, never sentences — the UI translates them. */
export type PasswordMessageKey = 'passwordTooShort' | 'reset.mismatch';

/**
 * A live message is a key we translate; a server message is already translated
 * by the Server Action. Keeping them distinguishable means the component never
 * has to guess whether it is holding a key or a sentence.
 */
export type FieldMessage =
  | { source: 'live'; key: PasswordMessageKey }
  | { source: 'server'; text: string };

export interface PasswordValues {
  password: string;
  confirm: string;
}

export interface PasswordFormMessages {
  password?: FieldMessage;
  confirm?: FieldMessage;
  /** Form-level, already translated — an expired link, a rejected password. */
  form?: string;
}

const live = (key: PasswordMessageKey): FieldMessage => ({ source: 'live', key });

export function passwordFormMessages({
  values,
  submitted,
  serverErrors,
  formError,
  pending = false,
  minLength = MIN_PASSWORD_LENGTH,
}: {
  values: PasswordValues;
  /**
   * The values as they were at the last submit, or `null` before the first one.
   *
   * `null` is also the no-JS path: the form posts, comes back with empty inputs,
   * and the server response is the only feedback there is — so it shows.
   */
  submitted: PasswordValues | null;
  serverErrors?: { password?: string; confirm?: string };
  formError?: string;
  /**
   * A newer submit is in flight. `state` still holds the *previous* response, so
   * every server-derived message is stale until this settles — hold them all.
   */
  pending?: boolean;
  minLength?: number;
}): PasswordFormMessages {
  /**
   * Does the server's answer still describe what is in this field? While a newer
   * submit is pending it describes a submission that has been superseded, so no.
   */
  const current = (field: keyof PasswordValues) =>
    !pending && (submitted === null || values[field] === submitted[field]);

  const serverFor = (field: keyof PasswordValues): FieldMessage | undefined => {
    const text = serverErrors?.[field];
    return text !== undefined && current(field) ? { source: 'server', text } : undefined;
  };

  // An empty field is not yet wrong — it is unfilled. Complaining before the
  // first keystroke turns a form into a scolding.
  const tooShort = values.password !== '' && values.password.length < minLength;

  // Only compare once there is something to compare with. Flagging a mismatch
  // after the first character of the confirmation says nothing about whether the
  // user made a mistake — at that point it is always true.
  const mismatched = values.confirm !== '' && values.confirm !== values.password;

  return {
    password: tooShort ? live('passwordTooShort') : serverFor('password'),
    confirm: mismatched ? live('reset.mismatch') : serverFor('confirm'),
    // Every form-level failure here is about the password that was sent — it was
    // the current one, or too weak, or the link that authorised it had expired.
    // Changing the password is what makes those answers stale.
    form: formError !== undefined && current('password') ? formError : undefined,
  };
}
