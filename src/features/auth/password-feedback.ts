/**
 * Which message each password field is currently showing (Spec 12 §3).
 *
 * Pure, because the interesting part is not *what* the messages say but **when a
 * message survives**: the first version of this form validated live and then, if
 * the live check passed, fell back to the field error the last submit had
 * returned. Fixing the typo therefore left the complaint on screen, which is the
 * opposite of what live validation is for.
 *
 * The rule that fixes it: **a field the user has edited is no longer described by
 * a server response that predates the edit.** Live checks own an edited field;
 * the server response only speaks for fields still untouched — which is also the
 * no-JS case, where the form comes back empty and the server's word is all there
 * is.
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

/** Fields the user has edited since this form mounted. */
export interface PasswordTouched {
  password: boolean;
  confirm: boolean;
}

export interface PasswordFieldMessages {
  password?: FieldMessage;
  confirm?: FieldMessage;
}

const live = (key: PasswordMessageKey): FieldMessage => ({ source: 'live', key });
const server = (text: string | undefined): FieldMessage | undefined =>
  text === undefined ? undefined : { source: 'server', text };

export function passwordFieldMessages({
  values,
  touched,
  serverErrors,
  minLength = MIN_PASSWORD_LENGTH,
}: {
  values: PasswordValues;
  touched: PasswordTouched;
  serverErrors?: { password?: string; confirm?: string };
  minLength?: number;
}): PasswordFieldMessages {
  // An empty field is not yet wrong — it is unfilled. Complaining before the
  // first keystroke turns a form into a scolding.
  const tooShort = values.password !== '' && values.password.length < minLength;

  // Only compare once there is something to compare with. Flagging a mismatch
  // after the first character of the confirmation is noise: it is *always* true
  // at that point and says nothing about whether the user made a mistake.
  const mismatched = values.confirm !== '' && values.confirm !== values.password;

  return {
    password: tooShort
      ? live('passwordTooShort')
      : touched.password
        ? undefined
        : server(serverErrors?.password),
    confirm: mismatched
      ? live('reset.mismatch')
      : touched.confirm
        ? undefined
        : server(serverErrors?.confirm),
  };
}
